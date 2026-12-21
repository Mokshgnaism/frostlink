// Sign-in (OTP-1…OTP-5, design §6.11; revised 21 Dec at the humans' request).
// - New people create an account: name, email, phone number, password. Cognito emails a 6-digit code, and the
//   account works once it is entered (the pre-sign-up trigger no longer auto-confirms).
// - Returning people log in with email + password (SRP: the password never leaves the browser).
// - Log in with email OR phone number + password. A phone number is looked up first
//   (POST /auth/lookup), because Cognito's username is the email.
// - "Forgot password": email or phone → FrostLink's own 6-digit code, sent to the account's
//   email → "update your password now or later?". Now sets it through PUT /me/password.
//   Accounts made before 21 Dec, which have no password, use the same path.
import { Amplify } from 'aws-amplify';
import {
  confirmSignIn,
  confirmUserAttribute,
  confirmSignUp,
  fetchAuthSession,
  resendSignUpCode,
  signIn,
  signOut,
  signUp,
  updateUserAttributes,
} from 'aws-amplify/auth';
import type { AccountLookup } from '@frostlink/shared';
import { config } from '../config.ts';

Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: config.userPoolId,
      userPoolClientId: config.webClientId,
      loginWith: { email: true },
    },
  },
});

export type SignInErrorKey =
  | 'wrongCode'
  | 'expired'
  | 'tooMany'
  | 'network'
  | 'generic'
  | 'wrongPassword'
  | 'exists'
  | 'weakPassword'
  | 'notConfirmed'
  | 'phoneTaken'
  | 'phoneInvalid'
  | 'identifier'
  | 'codeNotSent';

export function signInErrorKey(error: unknown): SignInErrorKey {
  const name = error instanceof Error ? error.name : '';
  if (name === 'CodeMismatchException') return 'wrongCode';
  if (name === 'UsernameExistsException') return 'exists';
  if (name === 'InvalidPasswordException') return 'weakPassword';
  if (name === 'UserNotConfirmedException') return 'notConfirmed';
  if (name === 'UserNotFoundException') return 'wrongPassword';
  if (name === 'BadIdentifier') return 'identifier';
  // The pre-sign-up trigger's refusals arrive as "PreSignUp failed with error PHONE_TAKEN."
  if (name === 'UserLambdaValidationException' && error instanceof Error) {
    if (error.message.includes('PHONE_TAKEN')) return 'phoneTaken';
    if (error.message.includes('PHONE_INVALID')) return 'phoneInvalid';
    // 22 Dec: the sign-in code email failed (create-auth-challenge).
    if (error.message.includes('could not be sent')) return 'codeNotSent';
  }
  // Cognito's own code email (sign-up, email change) could not be delivered.
  if (name === 'CodeDeliveryFailureException') return 'codeNotSent';
  if (name === 'ExpiredCodeException' || name === 'NotAuthorizedException') return 'expired';
  if (name === 'LimitExceededException' || name === 'TooManyRequestsException') return 'tooMany';
  if (name === 'NetworkError' || (error instanceof TypeError && /fetch/i.test(error.message))) {
    return 'network';
  }
  return 'generic';
}

// ---------------------------------------------------------------- email or phone

/**
 * A phone number in international form, or null. Ten digits are taken as an Indian mobile
 * number: "98765 43210" becomes "+919876543210".
 */
export function normalisePhone(input: string): string | null {
  const compact = input.replace(/[\s\-()]/g, '');
  const withPlus = /^\d{10}$/.test(compact)
    ? `+91${compact}`
    : /^91\d{10}$/.test(compact)
      ? `+${compact}`
      : compact;
  return /^\+[1-9]\d{7,14}$/.test(withPlus) ? withPlus : null;
}

/**
 * The username to log in with. An email is used as it is; a phone number is looked up
 * (POST /auth/lookup), which always answers, even for numbers without an account.
 */
async function usernameFor(identifier: string): Promise<string> {
  const value = identifier.trim();
  if (value.includes('@')) return value;
  const phone = normalisePhone(value);
  if (!phone) throw Object.assign(new Error('Not an email or phone'), { name: 'BadIdentifier' });
  const response = await fetch(`${config.apiUrl}/auth/lookup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone }),
  });
  if (!response.ok) throw Object.assign(new Error('Lookup failed'), { name: 'NetworkError' });
  const body = (await response.json()) as AccountLookup;
  return body.username;
}

/**
 * Forgot password, step 1: FrostLink's own 6-digit sign-in code goes to the account's email
 * (custom Cognito challenge; Cognito's built-in code is 8 digits). With
 * PreventUserExistenceErrors the screen behaves the same whether or not the account exists.
 */
export async function sendLoginCode(identifier: string): Promise<void> {
  const username = await usernameFor(identifier);
  // A half-finished earlier attempt would make signIn refuse; start clean.
  await signOut().catch(() => undefined);
  const result = await signIn({ username, options: { authFlowType: 'CUSTOM_WITHOUT_SRP' } });
  if (result.nextStep.signInStep !== 'CONFIRM_SIGN_IN_WITH_CUSTOM_CHALLENGE') {
    throw Object.assign(new Error(`Unexpected step ${result.nextStep.signInStep}`), {
      name: 'UnexpectedStep',
    });
  }
}

/** Step 2: 'DONE' when the code signed the person in, 'WRONG' when they can try again. */
export async function confirmLoginCode(code: string): Promise<'DONE' | 'WRONG'> {
  const result = await confirmSignIn({ challengeResponse: code });
  return result.isSignedIn ? 'DONE' : 'WRONG';
}

// ---------------------------------------------------------------- password accounts

/** Step 1 of a new account: Cognito emails a 6-digit code to `email`. */
export async function createAccount(email: string, phone: string, password: string) {
  await signOut().catch(() => undefined);
  await signUp({
    username: email,
    password,
    options: { userAttributes: { email, phone_number: phone } },
  });
}

/** Step 2: the 6-digit code proves the inbox is theirs and turns the account on. */
export async function confirmAccount(email: string, code: string): Promise<void> {
  await confirmSignUp({ username: email, confirmationCode: code });
}

export async function resendAccountCode(email: string): Promise<void> {
  await resendSignUpCode({ username: email });
}

/** Returns 'DONE', or 'VERIFY' when the account still needs its 6-digit email code. */
export async function logIn(identifier: string, password: string): Promise<'DONE' | 'VERIFY'> {
  const username = await usernameFor(identifier);
  await signOut().catch(() => undefined);
  try {
    const result = await signIn({
      username,
      password,
      options: { authFlowType: 'USER_AUTH', preferredChallenge: 'PASSWORD_SRP' },
    });
    if (result.isSignedIn) return 'DONE';
    if (result.nextStep.signInStep === 'CONFIRM_SIGN_UP') return 'VERIFY';
    throw Object.assign(new Error(`Unexpected step ${result.nextStep.signInStep}`), {
      name: 'UnexpectedStep',
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'UserNotConfirmedException') return 'VERIFY';
    throw error;
  }
}

// ---------------------------------------------------------------- profile changes (21 Dec)

/**
 * Change the login email: Cognito emails a 6-digit code to the new address and keeps the old
 * one for sign-in until it is confirmed.
 */
export async function requestEmailChange(email: string): Promise<'CODE_SENT' | 'DONE'> {
  const result = await updateUserAttributes({ userAttributes: { email } });
  return result.email.nextStep.updateAttributeStep === 'CONFIRM_ATTRIBUTE_WITH_CODE'
    ? 'CODE_SENT'
    : 'DONE';
}

export async function confirmEmailChange(code: string): Promise<void> {
  await confirmUserAttribute({ userAttributeKey: 'email', confirmationCode: code });
  await refreshSession();
}

/** A fresh ID token, so changed email and phone reach the app and the API. */
export async function refreshSession(): Promise<void> {
  await fetchAuthSession({ forceRefresh: true });
}

/** The ID token carries `sub` and `email`, which the API needs (withApi). */
export async function idToken(): Promise<string | null> {
  const session = await fetchAuthSession();
  return session.tokens?.idToken?.toString() ?? null;
}

export async function endSession(): Promise<void> {
  await signOut();
}
