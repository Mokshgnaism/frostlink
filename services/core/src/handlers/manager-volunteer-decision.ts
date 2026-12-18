// POST /manager/volunteers/{userId}/decision (TRU-2, TRU-3; p1 doc §3.6). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { VolunteerDecisionRequestSchema, VolunteerParamsSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { decideVolunteer } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'MANAGER', params: VolunteerParamsSchema, body: VolunteerDecisionRequestSchema },
  async ({ user, params, body, now }) =>
    ok(await decideVolunteer(userPorts, user, params.userId, body, now)),
);
