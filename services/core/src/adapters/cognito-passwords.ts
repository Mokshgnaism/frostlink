// Cognito side of PUT /me/password: AdminSetUserPassword, permanent (owner: P1).
import {
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { DomainError } from '@frostlink/shared';
import type { PasswordSetter } from '../domain/password.ts';

export class CognitoPasswordSetter implements PasswordSetter {
  constructor(
    private readonly userPoolId: string,
    private readonly client = new CognitoIdentityProviderClient({}),
  ) {}

  async set(email: string, password: string): Promise<void> {
    try {
      await this.client.send(
        new AdminSetUserPasswordCommand({
          UserPoolId: this.userPoolId,
          Username: email,
          Password: password,
          Permanent: true,
        }),
      );
    } catch (error) {
      if (error instanceof Error && error.name === 'InvalidPasswordException') {
        throw new DomainError('VALIDATION_FAILED', 'The password does not meet the rules', {
          field: 'body.password',
        });
      }
      throw error;
    }
  }
}
