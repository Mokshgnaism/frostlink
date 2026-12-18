// In-memory IdempotencyStore for tests (CODING_GUIDELINES §2, Liskov).
import type { HttpResponse } from '../http/responses.ts';
import { isClaimable, type IdempotencyRecord, type IdempotencyStore } from './idempotency-store.ts';

export class InMemoryIdempotencyStore implements IdempotencyStore {
  readonly records = new Map<string, IdempotencyRecord>();

  claim(record: IdempotencyRecord, nowSeconds: number): Promise<IdempotencyRecord | null> {
    const existing = this.records.get(record.id);
    if (existing && !isClaimable(existing, record.requestHash, nowSeconds)) {
      return Promise.resolve(structuredClone(existing));
    }
    this.records.set(record.id, structuredClone(record));
    return Promise.resolve(null);
  }

  complete(id: string, response: HttpResponse): Promise<void> {
    const existing = this.records.get(id);
    if (existing) this.records.set(id, { ...existing, status: 'COMPLETED', response });
    return Promise.resolve();
  }

  release(id: string): Promise<void> {
    if (this.records.get(id)?.status === 'IN_PROGRESS') this.records.delete(id);
    return Promise.resolve();
  }
}
