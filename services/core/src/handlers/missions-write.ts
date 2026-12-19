// Every POST under /missions and /mission-requests (MIS-1, MIS-2, MIS-3, MIS-7, MRQ-1…MRQ-3).
// One function per permission set (design §7): this one writes the Missions table.
// All routes are idempotent through withApi (QUA-2); the store's conditions stop double counts.
import { ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import {
  ConfirmPledgeRequestSchema,
  CreateMissionAskSchema,
  CreateMissionRequestSchema,
  DeclineMissionAskSchema,
  JoinMissionRequestSchema,
  MissionAskParamsSchema,
  MissionParamsSchema,
  PledgeParamsSchema,
  PledgeRequestSchema,
} from '@frostlink/shared';
import { apiDeps, missionPorts } from '../adapters/wiring.ts';
import {
  askForMission,
  confirmPledge,
  createMission,
  declineMissionAsk,
  finishMission,
  joinMission,
  leaveMission,
  pledgeToMission,
  supportMissionAsk,
} from '../domain/missions.ts';

const routes: Record<string, ApiHandler> = {
  'POST /missions': withApi(
    apiDeps,
    { auth: 'MANAGER', body: CreateMissionRequestSchema },
    async ({ user, body, now }) => ok(await createMission(missionPorts, user, body, now)),
  ),
  'POST /missions/{missionId}/join': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionParamsSchema, body: JoinMissionRequestSchema },
    async ({ user, params, body, now }) =>
      ok(await joinMission(missionPorts, user, params.missionId, body.roleId, now)),
  ),
  'POST /missions/{missionId}/leave': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionParamsSchema },
    async ({ user, params, now }) =>
      ok(await leaveMission(missionPorts, user, params.missionId, now)),
  ),
  'POST /missions/{missionId}/pledges': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionParamsSchema, body: PledgeRequestSchema },
    async ({ user, params, body, now }) =>
      ok(await pledgeToMission(missionPorts, user, params.missionId, body, now)),
  ),
  'POST /missions/{missionId}/pledges/{pledgeId}/confirm': withApi(
    apiDeps,
    { auth: 'ANY', params: PledgeParamsSchema, body: ConfirmPledgeRequestSchema },
    async ({ user, params, body }) =>
      ok(await confirmPledge(missionPorts, user, params.missionId, params.pledgeId, body.quantity)),
  ),
  'POST /missions/{missionId}/finish': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionParamsSchema },
    async ({ user, params, now }) =>
      ok(await finishMission(missionPorts, user, params.missionId, now)),
  ),
  'POST /mission-requests': withApi(
    apiDeps,
    { auth: 'ANY', body: CreateMissionAskSchema },
    async ({ user, body, now }) => ok(await askForMission(missionPorts, user, body, now)),
  ),
  'POST /mission-requests/{requestId}/support': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionAskParamsSchema },
    async ({ user, params }) => ok(await supportMissionAsk(missionPorts, user, params.requestId)),
  ),
  'POST /mission-requests/{requestId}/decline': withApi(
    apiDeps,
    { auth: 'MANAGER', params: MissionAskParamsSchema, body: DeclineMissionAskSchema },
    async ({ user, params, body }) =>
      ok(await declineMissionAsk(missionPorts, user, params.requestId, body.reason)),
  ),
};

export const handler = routeByKey(routes);
