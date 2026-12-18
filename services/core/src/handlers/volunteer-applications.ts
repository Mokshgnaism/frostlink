// POST /volunteer-applications (TRU-1; p1 doc §3.3). Owner: P1.
import { created, withApi } from '@frostlink/backend';
import { VolunteerApplicationRequestSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { submitVolunteerApplication } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', body: VolunteerApplicationRequestSchema },
  async ({ user, body, now }) =>
    created(await submitVolunteerApplication(userPorts, user, body, now), '/me'),
);
