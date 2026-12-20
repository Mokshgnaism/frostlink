// The manager queue and manager decisions (design §6.9; MAN-1, MAN-2, MAN-3, TRU-6).
// One queue, most urgent first. Every decision needs a reason, written into its Event (MAN-3).
import type {
  IncidentAggregate,
  IncidentRecord,
  UserDirectory,
  UserRecord,
} from '@frostlink/backend';
import {
  DomainError,
  QUEUE_KINDS,
  SEARCHING_STATES,
  isFinalState,
  type ManagerDecisionRequest,
  type ManagerQueue,
  type ManagerQueueItem,
  type QueueKind,
} from '@frostlink/shared';
import type { IncidentPorts } from './ports.ts';
import {
  hasTrustedHolder,
  heldPlaces,
  invalidState,
  newEvent,
  notFound,
  retryOnConflict,
  stateFromPlaces,
} from './rules.ts';
import { toSummary } from './views.ts';

export interface ManagerPorts extends IncidentPorts {
  directory: UserDirectory;
}

function managedAreas(user: UserRecord, allAreaIds: string[]): string[] {
  if (user.role === 'ADMIN') return allAreaIds;
  if (user.role === 'MANAGER') return user.managerOf;
  throw new DomainError('FORBIDDEN', 'Only managers can do this');
}

function assertAreaManager(user: UserRecord, incident: IncidentRecord): void {
  const isManager =
    user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(incident.areaId));
  if (!isManager) throw new DomainError('NOT_AREA_MANAGER', 'You do not manage this area');
}

/** Which queue an incident is waiting in, if any. Decided from META alone (no places needed). */
export function queueKindOf(incident: IncidentRecord): { kind: QueueKind; since: string } | null {
  if (isFinalState(incident.state)) return null;
  if (incident.type === 'DISASTER') return { kind: 'DISASTER', since: incident.createdAt };
  const awaitsRelease =
    incident.sensitive &&
    incident.locationRelease === null &&
    incident.placesTaken >= 2 &&
    (incident.state === 'ASSIGNED' || incident.state === 'IN_PROGRESS');
  if (awaitsRelease) return { kind: 'SENSITIVE_RELEASE', since: incident.updatedAt };
  if (incident.state === 'ESCALATED') return { kind: 'ESCALATED', since: incident.updatedAt };
  return null;
}

/** GET /manager/queue: everything waiting for this manager, already sorted (MAN-1). */
export async function managerQueue(ports: ManagerPorts, user: UserRecord): Promise<ManagerQueue> {
  const allAreaIds = (await ports.areas.list()).map((area) => area.areaId);
  const areaIds = managedAreas(user, allAreaIds);
  const items: ManagerQueueItem[] = [];
  if (areaIds.length > 0) {
    const page = await ports.incidents.list({
      view: 'AREA',
      userId: user.userId,
      areaIds,
      limit: 100,
    });
    for (const { incident } of page.items) {
      const waiting = queueKindOf(incident);
      if (!waiting) continue;
      items.push({
        kind: waiting.kind,
        priority: QUEUE_KINDS[waiting.kind],
        since: waiting.since,
        incident: toSummary(incident),
        volunteer: null,
      });
    }
  }
  // Volunteer applications come last (priority 6); they are decided at /manager/volunteers.
  for (const areaId of areaIds) {
    const applicants = await ports.directory.listVolunteers(areaId, 'APPLICANT', 50, undefined);
    for (const applicant of applicants.items) {
      items.push({
        kind: 'VOLUNTEER_APPLICATION',
        priority: QUEUE_KINDS.VOLUNTEER_APPLICATION,
        since: applicant.applicationSubmittedAt ?? applicant.createdAt,
        incident: null,
        volunteer: { userId: applicant.userId, displayName: applicant.displayName ?? 'Applicant' },
      });
    }
  }
  items.sort((a, b) => a.priority - b.priority || (a.since < b.since ? -1 : 1));
  return { items };
}

function searchTimer(next: IncidentRecord, now: Date) {
  return {
    task: {
      kind: 'SEARCH_WAVE' as const,
      incidentId: next.incidentId,
      episode: next.searchEpisode,
      wave: 1,
    },
    dueAt: now,
  };
}

/** POST /manager/incidents/{id}/decision (MAN-2). */
export async function decideIncident(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: ManagerDecisionRequest,
  now: Date,
): Promise<void> {
  const timers = await retryOnConflict(async () => {
    const aggregate: IncidentAggregate | null = await ports.incidents.get(incidentId);
    if (!aggregate) throw notFound();
    const { incident } = aggregate;
    assertAreaManager(user, incident);
    const nowIso = now.toISOString();
    const expected = { state: incident.state, version: incident.version };
    const eventFields = {
      reason: 'MANAGER_DECISION' as const,
      actorRole: 'MANAGER' as const,
      actorId: user.userId,
      note: request.reason,
    };

    switch (request.action) {
      case 'REOPEN': {
        if (incident.state !== 'ESCALATED') throw invalidState(incident.state);
        const state = stateFromPlaces(aggregate.places);
        const startsSearch = incident.placesTaken < incident.placesTotal;
        const next: IncidentRecord = {
          ...incident,
          state,
          searchEpisode: startsSearch ? incident.searchEpisode + 1 : incident.searchEpisode,
          searchStartedAt: startsSearch ? nowIso : incident.searchStartedAt,
          updatedAt: nowIso,
        };
        await ports.incidents.apply({
          expected,
          next,
          event: newEvent(incident, now, { type: 'INCIDENT_REOPENED', to: state, ...eventFields }),
        });
        return startsSearch ? [searchTimer(next, now)] : [];
      }
      case 'CLOSE': {
        if (incident.state !== 'ESCALATED') throw invalidState(incident.state);
        const held = heldPlaces(aggregate.places);
        await ports.incidents.apply({
          expected,
          next: {
            ...incident,
            state: 'UNMET',
            placesTaken: 0,
            closedAt: nowIso,
            updatedAt: nowIso,
          },
          places: held.map((place) => ({ ...place, state: 'RELEASED' as const, endedAt: nowIso })),
          users: [
            ...held.map((place) => ({
              userId: place.userId,
              op: 'FREE_PLACE' as const,
              incidentId,
            })),
            { userId: incident.reporterId, op: 'CLOSE_REPORT' as const },
          ],
          event: newEvent(incident, now, {
            type: 'INCIDENT_CLOSED_UNMET',
            to: 'UNMET',
            ...eventFields,
          }),
        });
        return [];
      }
      case 'SET_PLACES': {
        if (isFinalState(incident.state)) throw invalidState(incident.state);
        if (request.places < incident.placesTaken) {
          throw new DomainError('VALIDATION_FAILED', 'Fewer places than volunteers holding them', {
            field: 'body.places',
            details: { placesTaken: incident.placesTaken },
          });
        }
        const wasFull = incident.placesTaken >= incident.placesTotal;
        const startsSearch =
          wasFull &&
          request.places > incident.placesTaken &&
          SEARCHING_STATES.includes(incident.state);
        const next: IncidentRecord = {
          ...incident,
          placesTotal: request.places,
          searchEpisode: startsSearch ? incident.searchEpisode + 1 : incident.searchEpisode,
          searchStartedAt: startsSearch ? nowIso : incident.searchStartedAt,
          updatedAt: nowIso,
        };
        await ports.incidents.apply({
          expected,
          next,
          event: newEvent(incident, now, {
            type: 'PLACES_CHANGED',
            to: incident.state,
            ...eventFields,
          }),
        });
        return startsSearch ? [searchTimer(next, now)] : [];
      }
      case 'RELEASE_LOCATION': {
        if (!incident.sensitive) {
          throw new DomainError('VALIDATION_FAILED', 'Only sensitive incidents need a release', {
            field: 'body.action',
          });
        }
        if (incident.state !== 'ASSIGNED' && incident.state !== 'IN_PROGRESS') {
          throw invalidState(incident.state);
        }
        // TRU-6: two people, one of them Trusted, before a manager may release.
        if (heldPlaces(aggregate.places).length < 2 || !hasTrustedHolder(aggregate.places)) {
          throw new DomainError('INVALID_STATE', 'Needs two volunteers, one of them Trusted', {
            details: { current: incident.state },
          });
        }
        await ports.incidents.apply({
          expected,
          next: {
            ...incident,
            locationRelease: { by: user.userId, at: nowIso },
            updatedAt: nowIso,
          },
          event: newEvent(incident, now, {
            type: 'LOCATION_RELEASED',
            to: incident.state,
            ...eventFields,
          }),
        });
        return [];
      }
    }
  });
  for (const timer of timers) await ports.timers.schedule(timer.task, timer.dueAt);
}
