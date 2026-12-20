// Incidents, offers, the exact location and the manager queue through TanStack Query
// (docs/api/p3-reports-incidents.md). Every action returns the incident as it now stands, so the
// page redraws from the response. Each tap sends its own Idempotency-Key (QUA-2).
import type {
  AcceptRequest,
  CheckInRequest,
  ConfirmRequest,
  ExactLocation,
  FinishRequest,
  IncidentDetail,
  IncidentSummary,
  ManagerDecisionRequest,
  ManagerQueue,
  Page,
  StartRequest,
} from '@frostlink/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';

/** Until the live channel exists (P3 notify stack), open incident pages refresh on their own. */
const INCIDENT_REFRESH_MS = 10_000;

export type IncidentListView = 'MINE' | 'OFFERS' | 'AREA';

export const incidentKeys = {
  list: (view: IncidentListView) => ['incidents', view] as const,
  detail: (incidentId: string) => ['incident', incidentId] as const,
  location: (incidentId: string) => ['incident-location', incidentId] as const,
  queue: ['manager-queue'] as const,
};

export function useIncidents(view: IncidentListView, enabled = true) {
  return useQuery({
    queryKey: incidentKeys.list(view),
    queryFn: () => api.get<Page<IncidentSummary>>(`/incidents?view=${view}`),
    refetchInterval: INCIDENT_REFRESH_MS,
    enabled,
  });
}

export function useIncident(incidentId: string) {
  return useQuery({
    queryKey: incidentKeys.detail(incidentId),
    queryFn: () => api.get<IncidentDetail>(`/incidents/${encodeURIComponent(incidentId)}`),
    refetchInterval: INCIDENT_REFRESH_MS,
  });
}

/** Read only when the person asks: every read is written to the access log (TRU-5). */
export function useExactLocation(incidentId: string, enabled: boolean) {
  return useQuery({
    queryKey: incidentKeys.location(incidentId),
    queryFn: () => api.get<ExactLocation>(`/incidents/${encodeURIComponent(incidentId)}/location`),
    enabled,
    staleTime: Infinity,
    gcTime: 0, // never kept after the page closes (SAF-3)
    retry: false,
  });
}

function useIncidentAction<V>(incidentId: string, path: string, body: (variables: V) => unknown) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (variables: V) =>
      api
        .post<IncidentDetail>(
          `/incidents/${encodeURIComponent(incidentId)}/${path}`,
          body(variables),
        )
        .then((result) => result.body),
    onSuccess: async (incident) => {
      client.setQueryData(incidentKeys.detail(incidentId), incident);
      await client.invalidateQueries({ queryKey: ['incidents'] });
    },
  });
}

export const useAccept = (id: string) =>
  useIncidentAction<AcceptRequest>(id, 'accept', (request) => request);
export const useStart = (id: string) =>
  useIncidentAction<StartRequest>(id, 'start', (request) => request);
export const useCheckIn = (id: string) =>
  useIncidentAction<CheckInRequest>(id, 'check-in', (request) => request);
export const useRelease = (id: string) => useIncidentAction<undefined>(id, 'release', () => ({}));
export const useFinish = (id: string) =>
  useIncidentAction<FinishRequest>(id, 'finish', (request) => request);
export const useConfirm = (id: string) =>
  useIncidentAction<ConfirmRequest>(id, 'confirm', (request) => request);
export const useCancel = (id: string) => useIncidentAction<undefined>(id, 'cancel', () => ({}));

export function useManagerQueue(enabled = true) {
  return useQuery({
    queryKey: incidentKeys.queue,
    queryFn: () => api.get<ManagerQueue>('/manager/queue'),
    refetchInterval: INCIDENT_REFRESH_MS,
    enabled,
  });
}

export function useManagerDecision(incidentId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (decision: ManagerDecisionRequest) =>
      api
        .post<IncidentDetail>(
          `/manager/incidents/${encodeURIComponent(incidentId)}/decision`,
          decision,
        )
        .then((result) => result.body),
    onSuccess: async (incident) => {
      client.setQueryData(incidentKeys.detail(incidentId), incident);
      await client.invalidateQueries({ queryKey: incidentKeys.queue });
      await client.invalidateQueries({ queryKey: ['incidents'] });
    },
  });
}
