// PUT /me/password: set a password after signing in with the email code (added 21 Dec).
import { noContent, withApi } from '@frostlink/backend';
import { SetPasswordRequestSchema } from '@frostlink/shared';
import { apiDeps } from '../adapters/wiring.ts';
import { CognitoPasswordSetter } from '../adapters/cognito-passwords.ts';
import { setMyPassword } from '../domain/password.ts';

const passwords = new CognitoPasswordSetter(process.env.USER_POOL_ID ?? '');

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', body: SetPasswordRequestSchema },
  async ({ user, body, signedInAt, now }) => {
    await setMyPassword(passwords, user, body, signedInAt, now);
    return noContent();
  },
);
