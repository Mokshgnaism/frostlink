// HTTP response helpers. Every Lambda answers through these, so all
// responses share one shape (docs/api/README.md §4).

export interface HttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  body?: string;
}

/** Body of every error response (docs/api/README.md §4.2). */
export interface ApiErrorBody {
  /** UPPER_SNAKE_CASE code. Becomes the shared ErrorCode type once P2 adds it to packages/shared. */
  code: string;
  message: string;
  field?: string;
  details?: Record<string, unknown>;
  requestId: string;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' } as const;

function json(
  statusCode: number,
  body: unknown,
  headers: Record<string, string> = {},
): HttpResponse {
  return { statusCode, headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify(body) };
}

/** 200 with the resource as the body. */
export function ok(body: unknown, headers: Record<string, string> = {}): HttpResponse {
  return json(200, body, headers);
}

/** 201 with the new resource and a Location header pointing to it. */
export function created(body: unknown, location: string): HttpResponse {
  return json(201, body, { location });
}

/** 202 for work that finishes asynchronously, such as POST /reports. */
export function accepted(body: unknown): HttpResponse {
  return json(202, body);
}

/** 204 with no body. */
export function noContent(headers: Record<string, string> = {}): HttpResponse {
  return { statusCode: 204, headers };
}

/** An error response in the shared ApiError shape. */
export function problem(statusCode: number, error: ApiErrorBody): HttpResponse {
  if (statusCode < 400 || statusCode > 599) {
    throw new RangeError(`problem() needs a 4xx or 5xx status, got ${String(statusCode)}`);
  }
  return json(statusCode, error);
}
