// Cognito pre-sign-up trigger (owner: P1).
// Changed 21 Dec at the humans' request: people now create an account with a password, so a
// self sign-up is no longer auto-confirmed. Cognito sends a 6-digit code to the email and the
// account only works once that code is entered, which proves the inbox is theirs. Auto-confirming
// here would let anyone set a password on an email they don't own. Admin-created test accounts
// are confirmed by the seed script, not here.
// Also 21 Dec: a phone number (used to log in) must be well formed and belong to one account only.
import { PhoneSchema } from '@frostlink/shared';
import type { PreSignUpTriggerEvent } from 'aws-lambda';
import { CognitoPhoneDirectory, type PhoneDirectory } from '../adapters/cognito-phones.ts';

/** Cognito shows "PreSignUp failed with error <message>."; the web app looks for these words. */
export const PHONE_INVALID = 'PHONE_INVALID';
export const PHONE_TAKEN = 'PHONE_TAKEN';

export function makeHandler(phones: PhoneDirectory) {
  return async (event: PreSignUpTriggerEvent): Promise<PreSignUpTriggerEvent> => {
    const phone = event.request.userAttributes.phone_number;
    if (phone !== undefined && event.triggerSource === 'PreSignUp_SignUp') {
      if (!PhoneSchema.safeParse(phone).success) throw new Error(PHONE_INVALID);
      if (await phones.usernameFor(event.userPoolId, phone)) throw new Error(PHONE_TAKEN);
    }
    event.response.autoConfirmUser = false;
    event.response.autoVerifyEmail = false;
    return event;
  };
}

/** Leaves every sign-up for the 6-digit email check (OTP-1, as revised 21 Dec). */
export const handler = makeHandler(new CognitoPhoneDirectory());
