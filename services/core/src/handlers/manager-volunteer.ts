// GET /manager/volunteers/{userId} (p1 doc §3.5). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { VolunteerParamsSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { getVolunteer } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'MANAGER', params: VolunteerParamsSchema },
  async ({ user, params, now }) => ok(await getVolunteer(userPorts, user, params.userId, now)),
);
