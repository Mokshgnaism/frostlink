// Calls the core API with the ID token. Every POST/PUT sends an Idempotency-Key; a retry of the
// same submit reuses it, so resending never does the work twice (QUA-2, docs/api/README.md §3).
import { config } from '../config.ts';
import { idToken } from './auth.ts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface ErrorBody {
  code?: string;
  message?: string;
  field?: string;
}

export interface ApiResult<T> {
  body: T;
  headers: Headers;
}

export async function request<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  options: { body?: unknown; idempotencyKey?: string } = {},
): Promise<ApiResult<T>> {
  const token = await idToken();
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Not signed in');

  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') headers['idempotency-key'] = options.idempotencyKey ?? crypto.randomUUID();

  let response: Response;
  try {
    response = await fetch(`${config.apiUrl}${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Network error');
  }

  const text = await response.text();
  const parsed: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const error = (parsed ?? {}) as ErrorBody;
    throw new ApiError(
      response.status,
      error.code ?? (response.status === 404 ? 'NOT_FOUND' : 'UNKNOWN'),
      error.message ?? response.statusText,
      error.field,
    );
  }
  return { body: parsed as T, headers: response.headers };
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path).then((result) => result.body),
  post: <T>(path: string, body: unknown, idempotencyKey?: string) =>
    request<T>('POST', path, { body, ...(idempotencyKey ? { idempotencyKey } : {}) }),
  put: <T>(path: string, body: unknown, idempotencyKey?: string) =>
    request<T>('PUT', path, { body, ...(idempotencyKey ? { idempotencyKey } : {}) }),
};

/** The en.json key for an error, under `errors.`. */
export function errorKey(error: unknown): string {
  return error instanceof ApiError ? `errors.${error.code}` : 'errors.UNKNOWN';
}
