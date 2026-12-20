// GET /me (p1 doc §3.1). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { toMe } from '../domain/me.ts';
import { withPhotoUrl } from '../domain/user-use-cases.ts';

export const handler = withApi(apiDeps, { auth: 'ANY' }, async ({ user, now }) =>
  ok(await withPhotoUrl(userPorts, user, toMe(user, now))),
);
