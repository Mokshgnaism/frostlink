// Cognito "verify auth challenge response" trigger: is the typed 6-digit code the one we sent?
// (owner: P1, added 21 Dec). Compared in constant time.
import { timingSafeEqual } from 'node:crypto';
import type { VerifyAuthChallengeResponseTriggerEvent } from 'aws-lambda';

export function codesMatch(expected: string | undefined, typed: string | undefined): boolean {
  if (!expected || !typed) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(typed.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export function handler(
  event: VerifyAuthChallengeResponseTriggerEvent,
): Promise<VerifyAuthChallengeResponseTriggerEvent> {
  event.response.answerCorrect =
    !event.request.userNotFound &&
    codesMatch(event.request.privateChallengeParameters.answer, event.request.challengeAnswer);
  return Promise.resolve(event);
}
