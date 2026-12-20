// GET /incidents and GET /incidents/{incidentId} (STA-1, STA-2, MAT-2).
// One function per permission set (design §7): this one only reads Incidents and Events.
// No exact location here: that is GET /incidents/{incidentId}/location (incident-location.ts).
import { ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { IncidentParamsSchema, ListIncidentsQuerySchema } from '@frostlink/shared';
import { incidentPorts } from '../adapters/incident-wiring.ts';
import { rewardsPorts, rewardsStore } from '../adapters/rewards-wiring.ts';
import { myProof } from '../domain/rewards.ts';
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
    async ({ user, params, now }) => {
      // Who pays for it, if a helper does (21 Dec); that helper may follow its status too.
      const funding = await rewardsStore.getFunding(params.incidentId);
      const detail = await getIncidentDetail(incidentPorts, user, params.incidentId, now, funding);
      return ok({ ...detail, proof: await myProof(rewardsPorts, user, params.incidentId) });
    },
  ),
};

export const handler = routeByKey(routes);
