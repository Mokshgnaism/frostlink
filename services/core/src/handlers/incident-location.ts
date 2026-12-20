// GET /incidents/{incidentId}/location (TRU-4, TRU-5, TRU-6, SAF-3; design §6.7).
// The only HTTP function allowed to read SecureLocations (rule 2). Never logs the point.
// Not cached: the response carries Cache-Control: no-store.
import { ok, withApi } from '@frostlink/backend';
import { IncidentParamsSchema } from '@frostlink/shared';
import { locationPorts } from '../adapters/incident-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { getExactLocation } from '../domain/incidents/location.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', params: IncidentParamsSchema },
  async ({ user, params, now }) =>
    ok(await getExactLocation(locationPorts, user, params.incidentId, now), {
      'cache-control': 'no-store',
    }),
);
