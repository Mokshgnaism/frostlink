// Warmth Missions and mission requests through TanStack Query (plan §6).
// Every action sends its own Idempotency-Key, so a retried tap can't count twice (QUA-2).
import type {
  AreaId,
  CreateMissionAsk,
  CreateMissionRequest,
  MissionAsk,
  MissionAskList,
  MissionDetail,
  MissionList,
  PledgeRequest,
} from '@frostlink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

/** MIS-4: the street refreshes while the page is open, until P3's live channel pushes it. */
const STREET_REFRESH_MS = 15_000;

export const missionKeys = {
  list: (areaId: AreaId) => ['missions', areaId] as const,
  detail: (missionId: string) => ['mission', missionId] as const,
  asks: (areaId: AreaId) => ['mission-requests', areaId] as const,
};

export function useMissions(areaId: AreaId | null) {
  return useQuery({
    queryKey: missionKeys.list(areaId ?? ''),
    queryFn: () => api.get<MissionList>(`/missions?areaId=${encodeURIComponent(areaId ?? '')}`),
    enabled: areaId !== null,
  });
}

export function useMissionAsks(areaId: AreaId | null) {
  return useQuery({
    queryKey: missionKeys.asks(areaId ?? ''),
    queryFn: () =>
      api.get<MissionAskList>(`/mission-requests?areaId=${encodeURIComponent(areaId ?? '')}`),
    enabled: areaId !== null,
  });
}

export function useMission(missionId: string) {
  return useQuery({
    queryKey: missionKeys.detail(missionId),
    queryFn: () => api.get<MissionDetail>(`/missions/${missionId}`),
    refetchInterval: STREET_REFRESH_MS,
  });
}

/** One mutation shape for every action on a mission page: the server returns the new page. */
function useMissionAction<V>(
  missionId: string,
  path: (variables: V) => string,
  body: (variables: V) => unknown,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) =>
      api.post<MissionDetail>(path(variables), body(variables)).then((result) => result.body),
    onSuccess: async (mission) => {
      client.setQueryData(missionKeys.detail(missionId), mission);
      await client.invalidateQueries({ queryKey: missionKeys.list(mission.areaId) });
    },
  });
}

export function useJoinMission(missionId: string) {
  return useMissionAction<string>(
    missionId,
    () => `/missions/${missionId}/join`,
    (roleId) => ({ roleId }),
  );
}

export function useLeaveMission(missionId: string) {
  return useMissionAction<undefined>(
    missionId,
    () => `/missions/${missionId}/leave`,
    () => ({}),
  );
}

export function usePledge(missionId: string) {
  return useMissionAction<PledgeRequest>(
    missionId,
    () => `/missions/${missionId}/pledges`,
    (pledge) => pledge,
  );
}

export function useConfirmPledge(missionId: string) {
  return useMissionAction<{ pledgeId: string; quantity: number }>(
    missionId,
    ({ pledgeId }) => `/missions/${missionId}/pledges/${pledgeId}/confirm`,
    ({ quantity }) => ({ quantity }),
  );
}

export function useFinishMission(missionId: string) {
  return useMissionAction<undefined>(
    missionId,
    () => `/missions/${missionId}/finish`,
    () => ({}),
  );
}

export function useCreateMission() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: CreateMissionRequest) =>
      api.post<MissionDetail>('/missions', request).then((result) => result.body),
    onSuccess: async (mission) => {
      client.setQueryData(missionKeys.detail(mission.missionId), mission);
      await client.invalidateQueries({ queryKey: missionKeys.list(mission.areaId) });
      await client.invalidateQueries({ queryKey: missionKeys.asks(mission.areaId) });
    },
  });
}

/** Updates one request inside its area's list, so "I'd join" answers at once. */
function useAskAction<V>(post: (variables: V) => Promise<MissionAsk>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: post,
    onSuccess: (ask) => {
      client.setQueryData<MissionAskList>(missionKeys.asks(ask.areaId), (list) =>
        list
          ? {
              items: list.items.some((item) => item.requestId === ask.requestId)
                ? list.items.map((item) => (item.requestId === ask.requestId ? ask : item))
                : [ask, ...list.items],
            }
          : { items: [ask] },
      );
    },
  });
}

export function useAskForMission() {
  return useAskAction((request: CreateMissionAsk) =>
    api.post<MissionAsk>('/mission-requests', request).then((result) => result.body),
  );
}

export function useSupportAsk() {
  return useAskAction((requestId: string) =>
    api
      .post<MissionAsk>(`/mission-requests/${requestId}/support`, {})
      .then((result) => result.body),
  );
}

export function useDeclineAsk() {
  return useAskAction(({ requestId, reason }: { requestId: string; reason: string }) =>
    api
      .post<MissionAsk>(`/mission-requests/${requestId}/decline`, { reason })
      .then((result) => result.body),
  );
}
