// Setting a password (added 21 Dec at the humans' request; owner: P1).
// "Forgot password" signs the person in with the email code, then offers to set a password now
// or later. Cognito can't set a password from the browser without the old one, so the API does
// it. Only within a few minutes of that sign-in: an old, stolen session can't change it.
import { DomainError, type SetPasswordRequest } from '@frostlink/shared';
import type { UserRecord } from '@frostlink/backend';

export const FRESH_SIGN_IN_MS = 15 * 60 * 1000;

export interface PasswordSetter {
  /** Sets a permanent password; throws DomainError VALIDATION_FAILED if Cognito refuses it. */
  set(email: string, password: string): Promise<void>;
}

export async function setMyPassword(
  passwords: PasswordSetter,
  user: UserRecord,
  request: SetPasswordRequest,
  signedInAt: Date | null,
  now: Date,
): Promise<void> {
  if (!signedInAt || now.getTime() - signedInAt.getTime() > FRESH_SIGN_IN_MS) {
    throw new DomainError('SIGN_IN_AGAIN', 'Sign in with the email code again to set a password');
  }
  await passwords.set(user.email, request.password);
}
