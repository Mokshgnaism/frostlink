import type { PreSignUpTriggerEvent } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { PHONE_INVALID, PHONE_TAKEN, handler, makeHandler } from './pre-sign-up.ts';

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
  it('OTP-1: a self sign-up must confirm its email with the code (not auto-confirmed)', async () => {
    const result = await handler(
      makeEvent('PreSignUp_SignUp', { email: 'test.reporter@example.com' }),
    );
    expect(result.response.autoConfirmUser).toBe(false);
    expect(result.response.autoVerifyEmail).toBe(false);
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

  it('a phone number must be well formed and belong to one account', async () => {
    const withPhone = makeHandler({
      usernameFor: (_pool, phone) => Promise.resolve(phone === '+919876543210' ? 'someone' : null),
    });
    await expect(
      withPhone(
        makeEvent('PreSignUp_SignUp', { email: 'a@example.com', phone_number: '+919876543210' }),
      ),
    ).rejects.toThrow(PHONE_TAKEN);
    await expect(
      withPhone(makeEvent('PreSignUp_SignUp', { email: 'a@example.com', phone_number: '98765' })),
    ).rejects.toThrow(PHONE_INVALID);
    const ok = await withPhone(
      makeEvent('PreSignUp_SignUp', { email: 'a@example.com', phone_number: '+911234567890' }),
    );
    expect(ok.response.autoConfirmUser).toBe(false);
  });
});
