// Every POST under /incidents/{incidentId} (MAT-3…MAT-5, DEL-1…DEL-4, TRU-6, SAF-2).
// One function per permission set (design §7): this one writes Incidents, Events and the user
// links (activeIncidentId, openReports, confirmedJobs) in one transaction, and starts timers.
// All routes are idempotent through withApi (QUA-2); each returns the incident as it now stands.
import { ok, routeByKey, withApi, type ApiHandler, type UserRecord } from '@frostlink/backend';
import {
  AcceptRequestSchema,
  CancelRequestSchema,
  CheckInRequestSchema,
  ConfirmRequestSchema,
  FinishRequestSchema,
  IncidentParamsSchema,
  StartRequestSchema,
} from '@frostlink/shared';
import { incidentPorts } from '../adapters/incident-wiring.ts';
import { rewardsPorts, rewardsStore } from '../adapters/rewards-wiring.ts';
import { myProof } from '../domain/rewards.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { cancelIncident, confirmIncident, finishIncident } from '../domain/incidents/outcome.ts';
import {
  acceptPlace,
  checkIn,
  declineOffer,
  releasePlace,
  startPlace,
} from '../domain/incidents/places.ts';
import { getIncidentDetail } from '../domain/incidents/views.ts';

async function detailAfter(user: UserRecord, incidentId: string, now: Date) {
  // Include who pays for it (21 Dec), so the page doesn't lose it after an action.
  const funding = await rewardsStore.getFunding(incidentId);
  const detail = await getIncidentDetail(incidentPorts, user, incidentId, now, funding);
  return ok({ ...detail, proof: await myProof(rewardsPorts, user, incidentId) });
}

const routes: Record<string, ApiHandler> = {
  'POST /incidents/{incidentId}/accept': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema, body: AcceptRequestSchema },
    async ({ user, params, body, now }) => {
      await acceptPlace(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  // 21 Dec: say no to an offer; the next nearest volunteer is asked at once.
  'POST /incidents/{incidentId}/decline': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema },
    async ({ user, params, now }) => {
      await declineOffer(incidentPorts, user, params.incidentId, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/start': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema, body: StartRequestSchema },
    async ({ user, params, body, now }) => {
      await startPlace(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/check-in': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema, body: CheckInRequestSchema },
    async ({ user, params, body, now }) => {
      await checkIn(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/release': withApi(
    apiDeps,
    // ANY, not APPROVED: a volunteer whose approval lapsed must still be able to give a place back.
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params, now }) => {
      await releasePlace(incidentPorts, user, params.incidentId, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/finish': withApi(
    apiDeps,
    { auth: 'APPROVED_VOLUNTEER', params: IncidentParamsSchema, body: FinishRequestSchema },
    async ({ user, params, body, now }) => {
      await finishIncident(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/confirm': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema, body: ConfirmRequestSchema },
    async ({ user, params, body, now }) => {
      await confirmIncident(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
  'POST /incidents/{incidentId}/cancel': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema, body: CancelRequestSchema },
    async ({ user, params, body, now }) => {
      await cancelIncident(incidentPorts, user, params.incidentId, body, now);
      return detailAfter(user, params.incidentId, now);
    },
  ),
};

export const handler = routeByKey(routes);
