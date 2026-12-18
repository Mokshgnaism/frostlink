// GET /manager/volunteers (p1 doc §3.4). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { ListVolunteersQuerySchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { listVolunteers } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'MANAGER', query: ListVolunteersQuerySchema },
  async ({ user, query, now }) => ok(await listVolunteers(userPorts, user, query, now)),
);
