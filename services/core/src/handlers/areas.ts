// GET /areas (p1 doc §3.9). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { listAreas } from '../domain/user-use-cases.ts';

export const handler = withApi(apiDeps, { auth: 'ANY' }, async () =>
  ok(await listAreas(userPorts)),
);
