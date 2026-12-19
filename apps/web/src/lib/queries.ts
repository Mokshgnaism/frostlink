// Server data through TanStack Query. One hook per endpoint (docs/api/p1-platform-auth.md §3).
import type {
  AreaList,
  ListVolunteersQuery,
  ManagerChangeRequest,
  ManagerList,
  Me,
  UpdateMeRequest,
  VolunteerApplicationRequest,
  VolunteerDecisionRequest,
  VolunteerDetail,
  VolunteerList,
} from '@frostlink/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { api } from './api.ts';

export const keys = {
  me: ['me'] as const,
  areas: ['areas'] as const,
  managers: ['managers'] as const,
  volunteers: (status: string) => ['volunteers', status] as const,
  volunteer: (userId: string) => ['volunteer', userId] as const,
};

export function useMe(enabled = true) {
  return useQuery({ queryKey: keys.me, queryFn: () => api.get<Me>('/me'), enabled });
}

export function useAreas() {
  return useQuery({
    queryKey: keys.areas,
    queryFn: () => api.get<AreaList>('/areas'),
    staleTime: 5 * 60_000,
  });
}

/**
 * One Idempotency-Key per form submit: a retry of the same submit reuses it, a new
 * submit after success gets a fresh one (QUA-2).
 */
function useSubmitKey() {
  const key = useRef<string>(crypto.randomUUID());
  return {
    current: () => key.current,
    rotate: () => {
      key.current = crypto.randomUUID();
    },
  };
}

export function useUpdateMe() {
  const client = useQueryClient();
  const submitKey = useSubmitKey();
  return useMutation({
    mutationFn: (change: UpdateMeRequest) =>
      api.put<Me>('/me', change, submitKey.current()).then((result) => result.body),
    onSuccess: (me) => {
      submitKey.rotate();
      client.setQueryData(keys.me, me);
    },
  });
}

export function useApplyAsVolunteer() {
  const client = useQueryClient();
  const submitKey = useSubmitKey();
  return useMutation({
    mutationFn: (application: VolunteerApplicationRequest) =>
      api.post('/volunteer-applications', application, submitKey.current()),
    onSuccess: async () => {
      submitKey.rotate();
      await client.invalidateQueries({ queryKey: keys.me });
    },
  });
}

export function useVolunteers(
  filter: Omit<ListVolunteersQuery, 'limit' | 'cursor'>,
  enabled = true,
) {
  return useInfiniteQuery({
    enabled,
    queryKey: keys.volunteers(`${filter.status ?? ''}:${filter.areaId ?? ''}`),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '20' });
      if (filter.status) params.set('status', filter.status);
      if (filter.areaId) params.set('areaId', filter.areaId);
      if (pageParam) params.set('cursor', pageParam);
      return api.get<VolunteerList>(`/manager/volunteers?${params.toString()}`);
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}

export function useVolunteer(userId: string) {
  return useQuery({
    queryKey: keys.volunteer(userId),
    queryFn: () => api.get<VolunteerDetail>(`/manager/volunteers/${encodeURIComponent(userId)}`),
  });
}

export function useDecideVolunteer(userId: string) {
  const client = useQueryClient();
  const submitKey = useSubmitKey();
  return useMutation({
    mutationFn: (decision: VolunteerDecisionRequest) =>
      api
        .post<VolunteerDetail>(
          `/manager/volunteers/${encodeURIComponent(userId)}/decision`,
          decision,
          submitKey.current(),
        )
        .then((result) => result.body),
    onSuccess: async (detail) => {
      submitKey.rotate();
      client.setQueryData(keys.volunteer(userId), detail);
      await client.invalidateQueries({ queryKey: ['volunteers'] });
    },
  });
}

export function useManagers() {
  return useQuery({
    queryKey: keys.managers,
    queryFn: () => api.get<ManagerList>('/admin/managers'),
  });
}

export function useChangeManager() {
  const client = useQueryClient();
  const submitKey = useSubmitKey();
  return useMutation({
    mutationFn: (change: ManagerChangeRequest) =>
      api.post('/admin/managers', change, submitKey.current()),
    onSuccess: async (result) => {
      submitKey.rotate();
      await client.invalidateQueries({ queryKey: keys.managers });
      await client.invalidateQueries({ queryKey: keys.areas });
      return result;
    },
  });
}
