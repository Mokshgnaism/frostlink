// Finds the account that holds a phone number (owner: P1, added 21 Dec). Phone numbers live
// only in Cognito (the phone_number attribute), never in our tables or logs.
import {
  CognitoIdentityProviderClient,
  ListUsersCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { PhoneSchema } from '@frostlink/shared';

export interface PhoneDirectory {
  /** The username of the account with this number, or null. */
  usernameFor(userPoolId: string, phone: string): Promise<string | null>;
}

export class CognitoPhoneDirectory implements PhoneDirectory {
  private client: CognitoIdentityProviderClient | null = null;

  async usernameFor(userPoolId: string, phone: string): Promise<string | null> {
    // Checked first, so nothing but +digits ever reaches the filter.
    if (!PhoneSchema.safeParse(phone).success) return null;
    this.client ??= new CognitoIdentityProviderClient({});
    const result = await this.client.send(
      new ListUsersCommand({
        UserPoolId: userPoolId,
        Filter: `phone_number = "${phone}"`,
        Limit: 1,
      }),
    );
    return result.Users?.[0]?.Username ?? null;
  }
}
