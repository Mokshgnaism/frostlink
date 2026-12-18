// POST /admin/managers: appoint or remove a manager (MAN-4; p1 doc §3.8). Owner: P1.
import { noContent, ok, withApi } from '@frostlink/backend';
import { ManagerChangeRequestSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { changeManager } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ADMIN', body: ManagerChangeRequestSchema },
  async ({ user, body, now }) => {
    const result = await changeManager(userPorts, user, body, now);
    const headers: Record<string, string> =
      result.shortAreas.length > 0
        ? { 'x-warning': `FEWER_THAN_TWO_MANAGERS ${result.shortAreas.join(',')}` }
        : {};
    return result.manager ? ok(result.manager, headers) : noContent(headers);
  },
);
