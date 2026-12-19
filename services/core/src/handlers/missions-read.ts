// GET /missions, GET /missions/{missionId}, GET /mission-requests (MIS-1, MIS-3, MRQ-2).
// One function per permission set (design §7): this one only reads the Missions table.
import { ok, routeByKey, withApi, type ApiHandler } from '@frostlink/backend';
import { AreaQuerySchema, MissionParamsSchema } from '@frostlink/shared';
import { apiDeps, missionPorts } from '../adapters/wiring.ts';
import { getMission, listMissionAsks, listMissions } from '../domain/missions.ts';

const routes: Record<string, ApiHandler> = {
  'GET /missions': withApi(
    apiDeps,
    { auth: 'ANY', query: AreaQuerySchema },
    async ({ query, now }) => ok(await listMissions(missionPorts, query.areaId, now)),
  ),
  'GET /missions/{missionId}': withApi(
    apiDeps,
    { auth: 'ANY', params: MissionParamsSchema },
    async ({ user, params }) => ok(await getMission(missionPorts, user, params.missionId)),
  ),
  'GET /mission-requests': withApi(
    apiDeps,
    { auth: 'ANY', query: AreaQuerySchema },
    async ({ user, query }) => ok(await listMissionAsks(missionPorts, user, query.areaId)),
  ),
};

export const handler = routeByKey(routes);
