// Changing the login phone number and email from Profile (21 Dec; owner: P1).
// - Phone: one number per account. The server checks that, then updates Cognito (the person's
//   app reads it back from a refreshed token). Not SMS-verified (see AGENT_COMMUNICATION).
// - Email: the person changes it in Cognito with the 6-digit code sent to the new address (the
//   pool keeps the old one until then); afterwards this copies the verified email from their
//   refreshed token into their profile, so manager look-ups by email still work.
import type { UserRecord } from '@frostlink/backend';
import { DomainError } from '@frostlink/shared';

export interface AccountDirectory {
  usernameForPhone(phone: string): Promise<string | null>;
  setPhone(username: string, phone: string): Promise<void>;
}

export async function changePhone(
  directory: AccountDirectory,
  user: UserRecord,
  phone: string,
): Promise<void> {
  const owner = await directory.usernameForPhone(phone);
  if (owner && owner !== user.userId) {
    throw new DomainError('PHONE_TAKEN', 'Another account uses this number', {
      field: 'body.phone',
    });
  }
  await directory.setPhone(user.userId, phone);
}

/** The profile's email after a verified change; unchanged if the token says the same. */
export function syncedEmail(user: UserRecord, tokenEmail: string): UserRecord {
  const email = tokenEmail.toLowerCase();
  return email === user.email ? user : { ...user, email };
}
