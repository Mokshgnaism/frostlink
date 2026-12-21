// GET /incidents/{incidentId}/location (TRU-4, TRU-5, TRU-6, SAF-3; design §6.7), and live
// tracking (21 Dec): GET and PUT /incidents/{incidentId}/tracking.
// The only HTTP function allowed to read SecureLocations (rule 2). Never logs a point.
// Not cached: every response carries Cache-Control: no-store.
import { noContent, ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { IncidentParamsSchema, LivePositionSchema } from '@frostlink/shared';
import { locationPorts, trackingPorts } from '../adapters/incident-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { getExactLocation } from '../domain/incidents/location.ts';
import { getLiveTracking, shareLivePosition } from '../domain/incidents/tracking.ts';

const NO_STORE = { 'cache-control': 'no-store' };

const routes: Record<string, ApiHandler> = {
  'GET /incidents/{incidentId}/location': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params, now }) =>
      ok(await getExactLocation(locationPorts, user, params.incidentId, now), NO_STORE),
  ),
  'GET /incidents/{incidentId}/tracking': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params, now }) =>
      ok(await getLiveTracking(trackingPorts, user, params.incidentId, now), NO_STORE),
  ),
  'PUT /incidents/{incidentId}/tracking': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema, body: LivePositionSchema },
    async ({ user, params, body, now }) => {
      await shareLivePosition(trackingPorts, user, params.incidentId, body, now);
      return noContent();
    },
  ),
};

export const handler = routeByKey(routes);
