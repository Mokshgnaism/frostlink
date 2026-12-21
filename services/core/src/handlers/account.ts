// PUT /me/phone and PUT /me/email (21 Dec; owner: P1): see domain/account.ts.
import { noContent, ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { SetPhoneRequestSchema } from '@frostlink/shared';
import { CognitoAccountDirectory } from '../adapters/cognito-account.ts';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { changePhone, syncedEmail } from '../domain/account.ts';
import { toMe } from '../domain/me.ts';
import { withPhotoUrl } from '../domain/user-use-cases.ts';

const directory = new CognitoAccountDirectory(process.env.USER_POOL_ID ?? '');

const routes: Record<string, ApiHandler> = {
  'PUT /me/phone': withApi(
    apiDeps,
    { auth: 'ANY', body: SetPhoneRequestSchema },
    async ({ user, body }) => {
      await changePhone(directory, user, body.phone);
      return noContent();
    },
  ),
  'PUT /me/email': withApi(apiDeps, { auth: 'ANY' }, async ({ user, tokenEmail, now }) => {
    const next = syncedEmail(user, tokenEmail);
    const saved = next === user ? user : await userPorts.users.save({ previous: user, next });
    return ok(await withPhotoUrl(userPorts, saved, toMe(saved, now)));
  }),
};

export const handler = routeByKey(routes);
