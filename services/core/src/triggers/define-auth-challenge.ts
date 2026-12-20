// Cognito "define auth challenge" trigger: FrostLink's own 6-digit sign-in code (added 21 Dec,
// owner: P1). Cognito's built-in email code is 8 digits and can't be shortened, so "Forgot
// password" signs people in with this custom challenge instead: one code, 3 tries.
// An unknown email still gets a challenge (no email is sent), so the screen never reveals
// whether an account exists (OTP-5).
import { LOGIN_CODE_TRIES } from '@frostlink/shared';
import type { DefineAuthChallengeTriggerEvent } from 'aws-lambda';

export function handler(
  event: DefineAuthChallengeTriggerEvent,
): Promise<DefineAuthChallengeTriggerEvent> {
  const codeRounds = event.request.session.filter(
    (round) => round.challengeName === 'CUSTOM_CHALLENGE',
  );
  const last = codeRounds.at(-1);
  if (last?.challengeResult === true && !event.request.userNotFound) {
    event.response.issueTokens = true;
    event.response.failAuthentication = false;
  } else if (codeRounds.length >= LOGIN_CODE_TRIES) {
    event.response.issueTokens = false;
    event.response.failAuthentication = true;
  } else {
    event.response.issueTokens = false;
    event.response.failAuthentication = false;
    event.response.challengeName = 'CUSTOM_CHALLENGE';
  }
  return Promise.resolve(event);
}
