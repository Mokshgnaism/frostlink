// PUT /me (VOL-1, VOL-2; p1 doc §3.2). Owner: P1.
import { ok, withApi } from '@frostlink/backend';
import { UpdateMeRequestSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { updateMyProfile } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', body: UpdateMeRequestSchema },
  async ({ user, body, now }) => ok(await updateMyProfile(userPorts, user, body, now)),
);
