// Error codes shared by the API and the web app (docs/api/README.md §4.2).
// The API returns { code }, and the web app shows en.json errors.<code>.
// Add a code here before using it.

export const ERROR_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ACCOUNT_SUSPENDED: 403,
  APPROVAL_EXPIRED: 403,
  NOT_A_VOLUNTEER: 403,
  NOT_AREA_MANAGER: 403,
  CANNOT_DECIDE_OWN_APPLICATION: 403,
  /** Setting a password needs a fresh sign-in with the email code (added 21 Dec). */
  SIGN_IN_AGAIN: 403,
  JOB_TYPE_NOT_APPROVED: 403,
  OUTSIDE_APPROVED_AREA: 403,
  NOT_FOUND: 404,
  USER_NOT_FOUND: 404,
  AREA_NOT_FOUND: 404,
  INVALID_STATE: 409,
  CONFLICT: 409,
  ALREADY_APPLIED: 409,
  ALREADY_MANAGER: 409,
  NOT_A_MANAGER: 409,
  ROLE_FULL: 409,
  MISSION_STARTED: 409,
  MISSION_FINISHED: 409,
  // Incident engine (docs/plans/incident-engine.md)
  NOT_OFFERED: 403,
  NOT_YOUR_PLACE: 403,
  NOT_LEAD: 403,
  NOT_REPORTER: 403,
  LOCATION_CLOSED: 403,
  PLACES_FULL: 409,
  ALREADY_ACTIVE: 409,
  LAST_PLACE_FOR_TRUSTED: 409,
  TOO_MANY_OPEN_REPORTS: 429,
  // Helpers, coins and gifts (21 Dec)
  ALREADY_FUNDED: 409,
  NOT_FUNDER: 403,
  NOT_ENOUGH_COINS: 409,
  BELOW_MINIMUM: 400,
  // DigiLocker verification (21 Dec)
  IDENTITY_NOT_CONFIGURED: 503,
  PHONE_TAKEN: 409,
  // Masked calls (21 Dec)
  CALLING_NOT_SET_UP: 503,
  NO_PHONE_NUMBER: 409,
  CALL_FAILED: 502,
  IDENTITY_FAILED: 400,
  IDENTITY_IN_USE: 409,
  NO_GOVERNMENT_ID: 422,
  PAYMENT_FAILED: 402,
  NO_UPI_ID: 409,
  NOTHING_TO_PAY_OUT: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export interface DomainErrorOptions {
  field?: string;
  details?: Record<string, unknown>;
}

/** Thrown by domain code; the API middleware turns it into an HTTP error response. */
export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly field: string | undefined;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, message: string, options: DomainErrorOptions = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.field = options.field;
    this.details = options.details;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}
