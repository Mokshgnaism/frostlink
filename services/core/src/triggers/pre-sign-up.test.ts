import type { PreSignUpTriggerEvent } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { handler } from './pre-sign-up.ts';

function makeEvent(
  triggerSource: PreSignUpTriggerEvent['triggerSource'],
  userAttributes: Record<string, string>,
): PreSignUpTriggerEvent {
  return {
    version: '1',
    region: 'ap-south-1',
    userPoolId: 'ap-south-1_test',
    userName: 'test-user',
    callerContext: { awsSdkVersion: 'test', clientId: 'web' },
    triggerSource,
    request: { userAttributes },
    response: { autoConfirmUser: false, autoVerifyEmail: false, autoVerifyPhone: false },
  };
}

describe('pre-sign-up trigger', () => {
  it('OTP-1: auto-confirms a self sign-up and verifies the email', async () => {
    const result = await handler(
      makeEvent('PreSignUp_SignUp', { email: 'test.reporter@example.com' }),
    );
    expect(result.response.autoConfirmUser).toBe(true);
    expect(result.response.autoVerifyEmail).toBe(true);
  });

  it('leaves admin-created users alone', async () => {
    const result = await handler(
      makeEvent('PreSignUp_AdminCreateUser', { email: 'test.admin@example.com' }),
    );
    expect(result.response.autoConfirmUser).toBe(false);
    expect(result.response.autoVerifyEmail).toBe(false);
  });

  it('does not confirm a sign-up without an email', async () => {
    const result = await handler(makeEvent('PreSignUp_SignUp', {}));
    expect(result.response.autoConfirmUser).toBe(false);
  });
});
