// The phone number on an account, read from Cognito only to connect a masked call (21 Dec).
// Never returned to anyone and never logged.
import {
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { PhoneLookup } from '../domain/incidents/contact.ts';

export class CognitoPhoneLookup implements PhoneLookup {
  private client: CognitoIdentityProviderClient | null = null;

  constructor(private readonly userPoolId: string) {}

  async phoneOf(userId: string): Promise<string | null> {
    this.client ??= new CognitoIdentityProviderClient({});
    const user = await this.client.send(
      new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: userId }),
    );
    return (
      user.UserAttributes?.find((attribute) => attribute.Name === 'phone_number')?.Value ?? null
    );
  }
}
