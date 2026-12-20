// Finishing: the lead submits the outcome, the reporter (or a manager, for hazards) confirms,
// and the timers that close or escalate what nobody answers (DEL-3, DEL-4; lifecycle table).
import type {
  IncidentAggregate,
  PlaceRecord,
  UserLinkChange,
  UserRecord,
} from '@frostlink/backend';
import {
  COINS,
  CONFIRM_TIMEOUT_MINUTES,
  DomainError,
  scaledMs,
  type CancelRequest,
  type ConfirmRequest,
  type FinishRequest,
  type TimerTask,
} from '@frostlink/shared';
import type { IncidentPorts } from './ports.ts';
import { addMs, heldPlaces, invalidState, newEvent, notFound, retryOnConflict } from './rules.ts';

async function load(ports: IncidentPorts, incidentId: string): Promise<IncidentAggregate> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  return aggregate;
}

/** Ends every held place with `state` and frees each holder's active incident. */
function endHeldPlaces(
  aggregate: IncidentAggregate,
  state: 'FINISHED' | 'RELEASED',
  nowIso: string,
): { places: PlaceRecord[]; users: UserLinkChange[] } {
  const held = heldPlaces(aggregate.places);
  return {
    places: held.map((place) => ({ ...place, state, endedAt: nowIso })),
    users: held.map((place) => ({
      userId: place.userId,
      op: 'FREE_PLACE' as const,
      incidentId: aggregate.incident.incidentId,
    })),
  };
}

/** True if the user may confirm this incident: the reporter for help, a manager for hazards. */
export function canConfirm(aggregate: IncidentAggregate, user: UserRecord): boolean {
  const { incident } = aggregate;
  if (incident.type === 'HELP') return incident.reporterId === user.userId;
  return (
    user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(incident.areaId))
  );
}

/** The lead submits the outcome; the incident waits for confirmation (DEL-3). */
export async function finishIncident(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: FinishRequest,
  now: Date,
): Promise<void> {
  await retryOnConflict(async () => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    if (incident.state !== 'IN_PROGRESS') throw invalidState(incident.state);
    if (incident.leadId !== user.userId) {
      throw new DomainError('NOT_LEAD', 'Only the lead volunteer submits the outcome');
    }
    const expectedKind = incident.type === 'HELP' ? 'DELIVERY' : 'HAZARD';
    if (request.kind !== expectedKind) {
      throw new DomainError('VALIDATION_FAILED', `This incident needs a ${expectedKind} outcome`, {
        field: 'body.kind',
      });
    }
    const nowIso = now.toISOString();
    const ended = endHeldPlaces(aggregate, 'FINISHED', nowIso);
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: {
        ...incident,
        state: 'AWAITING_CONFIRMATION',
        outcome: {
          quantityDelivered: request.kind === 'DELIVERY' ? request.quantityDelivered : null,
          hazardState: request.kind === 'HAZARD' ? request.hazardState : null,
          note: request.note ?? null,
          submittedBy: user.userId,
          submittedAt: nowIso,
        },
        updatedAt: nowIso,
      },
      places: ended.places,
      users: ended.users,
      event: newEvent(incident, now, {
        type: 'OUTCOME_SUBMITTED',
        to: 'AWAITING_CONFIRMATION',
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'VOLUNTEER',
        actorId: user.userId,
      }),
    });
  });
  await ports.timers.schedule(
    { kind: 'CONFIRM_TIMEOUT', incidentId },
    addMs(now, scaledMs(CONFIRM_TIMEOUT_MINUTES, ports.timeScale)),
  );
}

/** Received → RESOLVED; not received → ESCALATED, into the manager queue (DEL-4). */
export async function confirmIncident(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: ConfirmRequest,
  now: Date,
): Promise<void> {
  await retryOnConflict(async () => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    if (incident.state !== 'AWAITING_CONFIRMATION') throw invalidState(incident.state);
    if (!canConfirm(aggregate, user)) {
      throw incident.type === 'HELP'
        ? new DomainError('NOT_REPORTER', 'Only the reporter confirms a delivery')
        : new DomainError('NOT_AREA_MANAGER', 'A manager of this area confirms a hazard');
    }
    const nowIso = now.toISOString();
    const reason = incident.type === 'HELP' ? 'REPORTER_CONFIRMED' : 'MANAGER_CONFIRMED';
    const actorRole = incident.type === 'HELP' ? 'REPORTER' : 'MANAGER';
    if (request.received) {
      // The reporter's rating goes with the job (21 Dec). The delivery partner's fee and coins
      // come later, when their delivery video is verified (domain/rewards.ts).
      const helpers = aggregate.places
        .filter((place) => place.state === 'FINISHED')
        .map((place) => ({
          userId: place.userId,
          op: 'CONFIRM_JOB' as const,
          ...(request.rating !== undefined && incident.type === 'HELP'
            ? { rating: request.rating }
            : {}),
        }));
      await ports.incidents.apply({
        expected: { state: incident.state, version: incident.version },
        next: { ...incident, state: 'RESOLVED', closedAt: nowIso, updatedAt: nowIso },
        users: [
          { userId: incident.reporterId, op: 'CLOSE_REPORT', coins: COINS.REPORT_RESOLVED },
          ...helpers,
        ],
        event: newEvent(incident, now, {
          type: 'INCIDENT_CONFIRMED',
          to: 'RESOLVED',
          reason,
          actorRole,
          actorId: user.userId,
        }),
      });
      return;
    }
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, state: 'ESCALATED', updatedAt: nowIso },
      event: newEvent(incident, now, {
        type: 'NOT_RECEIVED',
        to: 'ESCALATED',
        reason: 'NOT_RECEIVED',
        actorRole,
        actorId: user.userId,
      }),
    });
  });
}

/** The reporter cancels while it is OPEN or ASSIGNED; held places are released. */
export async function cancelIncident(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  _request: CancelRequest,
  now: Date,
): Promise<void> {
  await retryOnConflict(async () => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    if (incident.reporterId !== user.userId) {
      throw new DomainError('NOT_REPORTER', 'Only the reporter can cancel');
    }
    if (incident.state !== 'OPEN' && incident.state !== 'ASSIGNED') {
      throw invalidState(incident.state);
    }
    const nowIso = now.toISOString();
    const ended = endHeldPlaces(aggregate, 'RELEASED', nowIso);
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: {
        ...incident,
        state: 'CANCELLED',
        placesTaken: 0,
        closedAt: nowIso,
        updatedAt: nowIso,
      },
      places: ended.places,
      users: [...ended.users, { userId: incident.reporterId, op: 'CLOSE_REPORT' }],
      event: newEvent(incident, now, {
        type: 'INCIDENT_CANCELLED',
        to: 'CANCELLED',
        reason: 'REPORTER_CANCELLED',
        actorRole: 'REPORTER',
        actorId: user.userId,
      }),
    });
  });
}

/** 12 hours without an answer: RESOLVED, marked unconfirmed. */
export async function resolveUnconfirmed(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  return retryOnConflict(async () => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (aggregate?.incident.state !== 'AWAITING_CONFIRMATION') return false;
    const { incident } = aggregate;
    const nowIso = now.toISOString();
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: {
        ...incident,
        state: 'RESOLVED',
        unconfirmed: true,
        closedAt: nowIso,
        updatedAt: nowIso,
      },
      users: [{ userId: incident.reporterId, op: 'CLOSE_REPORT' }],
      event: newEvent(incident, now, {
        type: 'RESOLVED_UNCONFIRMED',
        to: 'RESOLVED',
        reason: 'NO_ANSWER_IN_12H',
        actorRole: 'SYSTEM',
      }),
    });
    return true;
  });
}

/** The need-by time passed before delivery: the managers take over (lifecycle table). */
export async function escalateAtNeedBy(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  return retryOnConflict(async () => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate) return false;
    const { incident } = aggregate;
    if (!['OPEN', 'ASSIGNED', 'IN_PROGRESS'].includes(incident.state)) return false;
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, state: 'ESCALATED', updatedAt: now.toISOString() },
      event: newEvent(incident, now, {
        type: 'INCIDENT_ESCALATED',
        to: 'ESCALATED',
        reason: 'NEED_BY_PASSED',
        actorRole: 'SYSTEM',
      }),
    });
    return true;
  });
}
