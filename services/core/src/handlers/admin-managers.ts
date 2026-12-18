// GET /admin/managers (p1 doc §3.7). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { listManagers } from '../domain/user-use-cases.ts';

export const handler = withApi(apiDeps, { auth: 'ADMIN' }, async () =>
  ok(await listManagers(userPorts)),
);
