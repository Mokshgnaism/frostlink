// Cognito side of PUT /me/phone (21 Dec; owner: P1).
import {
  AdminUpdateUserAttributesCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import type { AccountDirectory } from '../domain/account.ts';
import { CognitoPhoneDirectory } from './cognito-phones.ts';

export class CognitoAccountDirectory implements AccountDirectory {
  private readonly phones = new CognitoPhoneDirectory();
  private client: CognitoIdentityProviderClient | null = null;

  constructor(private readonly userPoolId: string) {}

  usernameForPhone(phone: string) {
    return this.phones.usernameFor(this.userPoolId, phone);
  }

  async setPhone(username: string, phone: string): Promise<void> {
    this.client ??= new CognitoIdentityProviderClient({});
    await this.client.send(
      new AdminUpdateUserAttributesCommand({
        UserPoolId: this.userPoolId,
        Username: username,
        UserAttributes: [{ Name: 'phone_number', Value: phone }],
      }),
    );
  }
}
