// Cognito pre-sign-up trigger (owner: P1).
// The app always calls signUp() before signIn() with an email code, so new and returning
// users follow one path and get exactly one code (OTP-1, OTP-5; design §6.11).
// Auto-confirming is safe: nobody can sign in without the code sent to that inbox.
import type { PreSignUpTriggerEvent } from 'aws-lambda';

/** Auto-confirms self sign-ups and marks their email verified. */
export function handler(event: PreSignUpTriggerEvent): Promise<PreSignUpTriggerEvent> {
  if (event.triggerSource === 'PreSignUp_SignUp' && event.request.userAttributes.email) {
    event.response.autoConfirmUser = true;
    event.response.autoVerifyEmail = true;
  }
  return Promise.resolve(event);
}
