// GET /me (p1 doc §3.1). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { apiDeps } from '../adapters/wiring.ts';
import { toMe } from '../domain/me.ts';

export const handler = withApi(apiDeps, { auth: 'ANY' }, ({ user, now }) =>
  Promise.resolve(ok(toMe(user, now))),
);
