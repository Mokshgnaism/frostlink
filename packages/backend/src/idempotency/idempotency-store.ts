// Idempotency-Key replay for POST/PUT (docs/api/README.md §3, design §7).
// withApi claims a key before running the handler, saves a successful response, and
// returns that response again when the same user retries with the same key and request.
import { DomainError } from '@frostlink/shared';
import type { HttpResponse } from '../http/responses.ts';

/** How long a saved response is replayed. */
export const IDEMPOTENCY_TTL_SECONDS = 60 * 60;
/** How long a claimed key stays locked if its Lambda dies before finishing (> API timeout of 30 s). */
export const IDEMPOTENCY_LOCK_SECONDS = 30;

export interface IdempotencyRecord {
  /** `<userId>#<Idempotency-Key>`: keys are scoped to the caller. */
  id: string;
  /** SHA-256 of method, path and body: the same key with another request is refused. */
  requestHash: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  response?: HttpResponse;
  /** Epoch seconds. A stale IN_PROGRESS claim with the same request may be taken over. */
  lockedUntil: number;
  /** Epoch seconds; the table's TTL attribute. */
  expiresAt: number;
}

export interface IdempotencyStore {
  /**
   * Claims `record.id` for a new request. Returns null when the claim succeeded, or the
   * record already holding the key (expired records and stale locks count as free).
   */
  claim(record: IdempotencyRecord, nowSeconds: number): Promise<IdempotencyRecord | null>;
  /** Saves the response of a claimed request so retries get it back. */
  complete(id: string, response: HttpResponse): Promise<void>;
  /** Frees a claimed key after an error, so the client may retry with the same key. */
  release(id: string): Promise<void>;
}

/** Whether `existing` may be replaced by a new claim (TTL deletion can lag by hours). */
export function isClaimable(
  existing: IdempotencyRecord,
  requestHash: string,
  nowSeconds: number,
): boolean {
  if (existing.expiresAt <= nowSeconds) return true;
  return (
    existing.status === 'IN_PROGRESS' &&
    existing.lockedUntil <= nowSeconds &&
    existing.requestHash === requestHash
  );
}

export const REPLAYED_HEADER = 'idempotent-replayed';

/**
 * Runs `run` at most once per key: a retry gets the saved response, a reused key with a
 * different request gets 422, and a retry while the first is still running gets 409.
 * Only 2xx responses are saved; after an error the same key may be used again.
 */
export async function runOnce(
  store: IdempotencyStore,
  request: { id: string; requestHash: string; now: Date },
  run: () => Promise<HttpResponse>,
): Promise<HttpResponse> {
  const nowSeconds = Math.floor(request.now.getTime() / 1000);
  const existing = await store.claim(
    {
      id: request.id,
      requestHash: request.requestHash,
      status: 'IN_PROGRESS',
      lockedUntil: nowSeconds + IDEMPOTENCY_LOCK_SECONDS,
      expiresAt: nowSeconds + IDEMPOTENCY_TTL_SECONDS,
    },
    nowSeconds,
  );

  if (existing) {
    if (existing.requestHash !== request.requestHash) {
      throw new DomainError(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request',
        { field: 'headers.idempotency-key' },
      );
    }
    if (existing.status === 'COMPLETED' && existing.response) {
      const saved = existing.response;
      return { ...saved, headers: { ...saved.headers, [REPLAYED_HEADER]: 'true' } };
    }
    throw new DomainError(
      'CONFLICT',
      'A request with this Idempotency-Key is still running; retry in a few seconds',
      { field: 'headers.idempotency-key' },
    );
  }

  let response: HttpResponse;
  try {
    response = await run();
  } catch (error) {
    await store.release(request.id);
    throw error;
  }
  if (response.statusCode >= 200 && response.statusCode < 300) {
    await store.complete(request.id, response);
  } else {
    await store.release(request.id);
  }
  return response;
}
