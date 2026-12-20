// GET /manager/queue and POST /manager/incidents/{incidentId}/decision (MAN-1, MAN-2, MAN-3).
// Area checks happen in the domain from the stored user (MAN-4), never from the token.
import { ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { IncidentParamsSchema, ManagerDecisionRequestSchema } from '@frostlink/shared';
import { incidentPorts, managerPorts } from '../adapters/incident-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { decideIncident, managerQueue } from '../domain/incidents/manager.ts';
import { getIncidentDetail } from '../domain/incidents/views.ts';

const routes: Record<string, ApiHandler> = {
  'GET /manager/queue': withApi(apiDeps, { auth: 'MANAGER' }, async ({ user }) =>
    ok(await managerQueue(managerPorts, user)),
  ),
  'POST /manager/incidents/{incidentId}/decision': withApi(
    apiDeps,
    { auth: 'MANAGER', params: IncidentParamsSchema, body: ManagerDecisionRequestSchema },
    async ({ user, params, body, now }) => {
      await decideIncident(incidentPorts, user, params.incidentId, body, now);
      return ok(await getIncidentDetail(incidentPorts, user, params.incidentId, now));
    },
  ),
};

export const handler = routeByKey(routes);
