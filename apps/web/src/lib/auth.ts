// Email-code sign-in (OTP-1…OTP-5, design §6.11). One path for new and returning people:
// signUp (the pre-sign-up trigger auto-confirms; "already exists" is ignored), then USER_AUTH
// with EMAIL_OTP. Cognito's PreventUserExistenceErrors keeps both paths identical (OTP-5).
import { Amplify } from 'aws-amplify';
import { confirmSignIn, fetchAuthSession, signIn, signOut, signUp } from 'aws-amplify/auth';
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

export type SignInErrorKey = 'wrongCode' | 'expired' | 'tooMany' | 'network' | 'generic';

export function signInErrorKey(error: unknown): SignInErrorKey {
  const name = error instanceof Error ? error.name : '';
  if (name === 'CodeMismatchException') return 'wrongCode';
  if (name === 'ExpiredCodeException' || name === 'NotAuthorizedException') return 'expired';
  if (name === 'LimitExceededException' || name === 'TooManyRequestsException') return 'tooMany';
  if (name === 'NetworkError' || (error instanceof TypeError && /fetch/i.test(error.message))) {
    return 'network';
  }
  return 'generic';
}

/** Sends a code to `email`. Works the same whether or not the account exists. */
export async function sendCode(email: string): Promise<void> {
  try {
    await signUp({ username: email, options: { userAttributes: { email } } });
  } catch (error) {
    if (!(error instanceof Error && error.name === 'UsernameExistsException')) throw error;
  }
  // A half-finished earlier attempt would make signIn refuse; start clean.
  await signOut().catch(() => undefined);
  const result = await signIn({
    username: email,
    options: { authFlowType: 'USER_AUTH', preferredChallenge: 'EMAIL_OTP' },
  });
  if (result.nextStep.signInStep !== 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE') {
    throw Object.assign(new Error(`Unexpected step ${result.nextStep.signInStep}`), {
      name: 'UnexpectedStep',
    });
  }
}

/**
 * Seeded test accounts (`@example.com`) can't receive email, so for demos they sign in with the
 * shared test password instead (dev only: the accounts exist only in the dev pool).
 */
export function isTestAccount(email: string): boolean {
  return email.trim().toLowerCase().endsWith('@example.com');
}

/** Returns true when the password signed the test account in. */
export async function signInWithPassword(email: string, password: string): Promise<boolean> {
  await signOut().catch(() => undefined);
  const result = await signIn({
    username: email.trim(),
    password,
    options: { authFlowType: 'USER_AUTH', preferredChallenge: 'PASSWORD' },
  });
  return result.isSignedIn;
}

/** Returns true when the code signed the person in. */
export async function confirmCode(code: string): Promise<boolean> {
  const result = await confirmSignIn({ challengeResponse: code });
  return result.isSignedIn;
}

/** The ID token carries `sub` and `email`, which the API needs (withApi). */
export async function idToken(): Promise<string | null> {
  const session = await fetchAuthSession();
  return session.tokens?.idToken?.toString() ?? null;
}

export async function endSession(): Promise<void> {
  await signOut();
}
