// GET /incidents and GET /incidents/{incidentId} (STA-1, STA-2, MAT-2).
// One function per permission set (design §7): this one only reads Incidents and Events.
// No exact location here: that is GET /incidents/{incidentId}/location (incident-location.ts).
import { ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { IncidentParamsSchema, ListIncidentsQuerySchema } from '@frostlink/shared';
import { incidentPorts } from '../adapters/incident-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { getIncidentDetail, listIncidents } from '../domain/incidents/views.ts';

const routes: Record<string, ApiHandler> = {
  'GET /incidents': withApi(
    apiDeps,
    { auth: 'ANY', query: ListIncidentsQuerySchema },
    async ({ user, query, now }) => ok(await listIncidents(incidentPorts, user, query, now)),
  ),
  'GET /incidents/{incidentId}': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params, now }) =>
      ok(await getIncidentDetail(incidentPorts, user, params.incidentId, now)),
  ),
};

export const handler = routeByKey(routes);
