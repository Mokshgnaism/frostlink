// Places: accept, start, check in, release, and the timers that give a place back when a promise
// is missed (design §6.4, §6.5; MAT-3…MAT-5, DEL-1, DEL-2, TRU-1, TRU-6, SAF-2).
import type {
  IncidentAggregate,
  IncidentChange,
  PlaceRecord,
  UserRecord,
} from '@frostlink/backend';
import {
  CHECK_IN_REPLY_MINUTES,
  DomainError,
  SEARCHING_STATES,
  SEARCH_WAVES_KM,
  START_DEADLINE_MINUTES,
  newUlid,
  scaledMs,
  type AcceptRequest,
  type ActorRole,
  type CheckInRequest,
  type EventReason,
  type PlaceState,
  type StartRequest,
  type TimerTask,
} from '@frostlink/shared';
import type { IncidentPorts } from './ports.ts';
import { nearestVolunteers } from './search.ts';
import {
  addMs,
  findPlace,
  hasTrustedHolder,
  heldPlaces,
  invalidState,
  newEvent,
  nextLeadId,
  notFound,
  retryOnConflict,
  stateFromPlaces,
  withPlace,
} from './rules.ts';

interface PendingTimer {
  task: TimerTask;
  dueAt: Date;
}

async function scheduleAll(ports: IncidentPorts, timers: readonly PendingTimer[]): Promise<void> {
  for (const timer of timers) await ports.timers.schedule(timer.task, timer.dueAt);
}

function startDeadline(ports: IncidentPorts, place: PlaceRecord): PendingTimer {
  return {
    task: {
      kind: 'START_DEADLINE',
      incidentId: place.incidentId,
      userId: place.userId,
      attemptId: place.attemptId,
    },
    dueAt: addMs(new Date(place.takenAt), scaledMs(START_DEADLINE_MINUTES, ports.timeScale)),
  };
}

function checkInDue(place: PlaceRecord): PendingTimer {
  return {
    task: {
      kind: 'CHECK_IN_DUE',
      incidentId: place.incidentId,
      userId: place.userId,
      attemptId: place.attemptId,
      checkInSeq: place.checkInSeq,
    },
    dueAt: new Date(place.eta ?? place.takenAt),
  };
}

async function load(ports: IncidentPorts, incidentId: string): Promise<IncidentAggregate> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  return aggregate;
}

function myHeldPlace(aggregate: IncidentAggregate, userId: string): PlaceRecord {
  const place = findPlace(aggregate, userId);
  if (!place || !['ASSIGNED', 'IN_PROGRESS'].includes(place.state)) {
    throw new DomainError('NOT_YOUR_PLACE', 'You do not hold a place on this incident');
  }
  return place;
}

// ------------------------------------------------------------------ accept (the semaphore)

/** Takes a place (design §6.4). Five accepts on three places: exactly three succeed (MAT-3). */
export async function acceptPlace(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: AcceptRequest,
  now: Date,
): Promise<void> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[]> => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    const existing = findPlace(aggregate, user.userId);
    // A retry of an accept that already went through: re-arm its timer and succeed.
    if (existing?.state === 'ASSIGNED') return [startDeadline(ports, existing)];
    if (existing?.state === 'IN_PROGRESS') return [];

    const offer = aggregate.offers.find((candidate) => candidate.userId === user.userId);
    // Offers only ever go to eligible volunteers, never to the reporter (MAT-1, TRU-1).
    if (offer?.outcome !== 'PENDING') {
      throw new DomainError('NOT_OFFERED', 'This incident was not offered to you');
    }
    if (!SEARCHING_STATES.includes(incident.state)) throw invalidState(incident.state);
    if (incident.placesTaken >= incident.placesTotal) {
      throw new DomainError('PLACES_FULL', 'Every place is already taken', {
        details: { placesTotal: incident.placesTotal },
      });
    }
    if (incident.type !== 'HELP' && request.safetyConfirmed !== true) {
      throw new DomainError('VALIDATION_FAILED', 'Confirm the safety rules to accept a hazard', {
        field: 'body.safetyConfirmed',
      });
    }
    const isTrusted = user.volunteerStatus === 'TRUSTED';
    const isLastPlace = incident.placesTotal - incident.placesTaken === 1;
    // TRU-6: on a sensitive incident the last place is kept for a Trusted volunteer.
    if (incident.sensitive && isLastPlace && !isTrusted && !hasTrustedHolder(aggregate.places)) {
      throw new DomainError('LAST_PLACE_FOR_TRUSTED', 'The last place is for a Trusted volunteer');
    }
    if (user.activeIncidentId !== null && user.activeIncidentId !== incidentId) {
      throw new DomainError('ALREADY_ACTIVE', 'Finish or release your current incident first');
    }

    const nowIso = now.toISOString();
    const place: PlaceRecord = {
      incidentId,
      userId: user.userId,
      state: 'ASSIGNED',
      attemptId: newUlid(now),
      takenAt: nowIso,
      startedAt: null,
      eta: null,
      arrivedAt: null,
      checkInSeq: 0,
      checkInAskedAt: null,
      endedAt: null,
      displayName: user.displayName ?? 'Volunteer',
      approvedByGroup: user.approvedBy?.group ?? null,
      isTrusted,
    };
    const nextState = incident.state === 'OPEN' ? 'ASSIGNED' : incident.state;
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: {
        ...incident,
        state: nextState,
        placesTaken: incident.placesTaken + 1,
        leadId: incident.leadId ?? user.userId,
        updatedAt: nowIso,
      },
      places: [place],
      offers: [{ ...offer, outcome: 'ACCEPTED' }],
      // Checked again inside the transaction: not suspended, approval live, no other incident.
      users: [{ userId: user.userId, op: 'TAKE_PLACE', incidentId, now: nowIso }],
      event: newEvent(incident, now, {
        type: 'PLACE_ACCEPTED',
        to: nextState,
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'VOLUNTEER',
        actorId: user.userId,
      }),
    });
    return [startDeadline(ports, place)];
  });
  await scheduleAll(ports, timers);
}

// ------------------------------------------------------------------ decline (21 Dec)

/**
 * POST /incidents/{id}/decline: the volunteer says no to an offer. They are never asked about
 * it again, and in the same transaction the next nearest eligible volunteer within that offer's
 * radius is asked, so the search never waits for the next wave. A volunteer who already took a
 * place gives it back with release instead. Declining twice changes nothing.
 */
export async function declineOffer(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  now: Date,
): Promise<void> {
  await retryOnConflict(async () => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    const offer = aggregate.offers.find((candidate) => candidate.userId === user.userId);
    if (offer?.outcome === 'DECLINED') return;
    if (offer?.outcome !== 'PENDING') {
      throw new DomainError('NOT_OFFERED', 'This incident was not offered to you');
    }
    const excluded = [...new Set([...incident.excluded, user.userId])];
    const next = {
      ...incident,
      excluded,
      declinedCount: (incident.declinedCount ?? 0) + 1,
      updatedAt: now.toISOString(),
    };
    // Ask one more volunteer in the declined offer's place (never the decliner: excluded).
    const searching =
      SEARCHING_STATES.includes(incident.state) && incident.placesTaken < incident.placesTotal;
    const waveKm: number = SEARCH_WAVES_KM[offer.wave - 1] ?? SEARCH_WAVES_KM[2];
    const replacement = searching
      ? await nearestVolunteers(ports, { ...aggregate, incident: next }, waveKm, now, 1)
      : [];
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next,
      offers: [
        { ...offer, outcome: 'DECLINED' },
        ...replacement.map(({ userId, distanceM }) => ({
          incidentId,
          userId,
          episode: incident.searchEpisode,
          wave: offer.wave,
          sentAt: now.toISOString(),
          outcome: 'PENDING' as const,
          distanceM,
        })),
      ],
      event: newEvent(incident, now, {
        type: 'OFFER_DECLINED',
        to: incident.state,
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'VOLUNTEER',
        actorId: user.userId,
      }),
    });
  });
}

// ------------------------------------------------------------------ start and check in

/** The volunteer starts and gives an arrival time (DEL-1). The arrival loop begins. */
export async function startPlace(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: StartRequest,
  now: Date,
): Promise<void> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[]> => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    const place = myHeldPlace(aggregate, user.userId);
    if (place.state === 'IN_PROGRESS') return [checkInDue(place)];
    if (!['ASSIGNED', 'IN_PROGRESS'].includes(incident.state)) throw invalidState(incident.state);
    const started: PlaceRecord = {
      ...place,
      state: 'IN_PROGRESS',
      startedAt: now.toISOString(),
      // Durations go through TIME_SCALE (rule 6), so the check-in comes on time in demo mode.
      eta: addMs(now, scaledMs(request.etaMinutes, ports.timeScale)).toISOString(),
    };
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, state: 'IN_PROGRESS', updatedAt: now.toISOString() },
      places: [started],
      event: newEvent(incident, now, {
        type: 'PLACE_STARTED',
        to: 'IN_PROGRESS',
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'VOLUNTEER',
        actorId: user.userId,
      }),
    });
    return [checkInDue(started)];
  });
  await scheduleAll(ports, timers);
}

/** "Still coming" with a new arrival time, or "I'm here", which ends the arrival loop. */
export async function checkIn(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  request: CheckInRequest,
  now: Date,
): Promise<void> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[]> => {
    const aggregate = await load(ports, incidentId);
    const { incident } = aggregate;
    const place = myHeldPlace(aggregate, user.userId);
    if (place.state !== 'IN_PROGRESS') {
      throw new DomainError('INVALID_STATE', 'Start before checking in', {
        details: { current: incident.state },
      });
    }
    const isArrival = 'arrived' in request;
    const next: PlaceRecord = {
      ...place,
      // A new sequence number makes every older check-in timer a no-op.
      checkInSeq: place.checkInSeq + 1,
      checkInAskedAt: null,
      arrivedAt: isArrival ? now.toISOString() : place.arrivedAt,
      eta: isArrival
        ? place.eta
        : addMs(now, scaledMs(request.etaMinutes, ports.timeScale)).toISOString(),
    };
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, updatedAt: now.toISOString() },
      places: [next],
      event: newEvent(incident, now, {
        type: isArrival ? 'ARRIVED' : 'CHECKED_IN',
        to: incident.state,
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'VOLUNTEER',
        actorId: user.userId,
      }),
    });
    return isArrival ? [] : [checkInDue(next)];
  });
  await scheduleAll(ports, timers);
}

// ------------------------------------------------------------------ giving a place back

/**
 * The one way a place is given back: release, timeout and (later) suspension all use it, so the
 * count can never drift (MAT-4). Returns the change and the timer for a new search, if any.
 */
export function returnPlaceChange(
  aggregate: IncidentAggregate,
  userId: string,
  endState: Extract<PlaceState, 'RELEASED' | 'TIMED_OUT' | 'REMOVED'>,
  reason: EventReason,
  actorRole: ActorRole,
  now: Date,
): { change: IncidentChange; timers: PendingTimer[] } {
  const { incident } = aggregate;
  const place = findPlace(aggregate, userId);
  if (!place || !heldPlaces([place]).length) throw new DomainError('NOT_YOUR_PLACE', 'No place');
  const nowIso = now.toISOString();
  const ended: PlaceRecord = { ...place, state: endState, endedAt: nowIso };
  const places = withPlace(aggregate.places, ended);
  const isActive = ['ASSIGNED', 'IN_PROGRESS'].includes(incident.state);
  const nextState = isActive ? stateFromPlaces(places) : incident.state;
  const placesTaken = Math.max(0, incident.placesTaken - 1);
  // DEL-2: a free place on an active incident starts a new search at once, with no human.
  const startsSearch = SEARCHING_STATES.includes(nextState) && placesTaken < incident.placesTotal;
  const searchEpisode = startsSearch ? incident.searchEpisode + 1 : incident.searchEpisode;
  const next = {
    ...incident,
    state: nextState,
    placesTaken,
    leadId: incident.leadId === userId ? nextLeadId(places) : incident.leadId,
    excluded:
      endState === 'TIMED_OUT' ? [...new Set([...incident.excluded, userId])] : incident.excluded,
    searchEpisode,
    searchStartedAt: startsSearch ? nowIso : incident.searchStartedAt,
    updatedAt: nowIso,
  };
  return {
    change: {
      expected: { state: incident.state, version: incident.version },
      next,
      places: [ended],
      users: [{ userId, op: 'FREE_PLACE', incidentId: incident.incidentId }],
      event: newEvent(incident, now, {
        type: endState === 'TIMED_OUT' ? 'PLACE_TIMED_OUT' : 'PLACE_RELEASED',
        to: nextState,
        reason,
        actorRole,
        actorId: actorRole === 'SYSTEM' ? null : userId,
      }),
    },
    timers: startsSearch
      ? [
          {
            task: {
              kind: 'SEARCH_WAVE',
              incidentId: incident.incidentId,
              episode: searchEpisode,
              wave: 1,
            },
            dueAt: now,
          },
        ]
      : [],
  };
}

/** The volunteer gives their place back. */
export async function releasePlace(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  now: Date,
): Promise<void> {
  const timers = await retryOnConflict(async () => {
    const aggregate = await load(ports, incidentId);
    myHeldPlace(aggregate, user.userId);
    const { change, timers: next } = returnPlaceChange(
      aggregate,
      user.userId,
      'RELEASED',
      'VOLUNTEER_ACTION',
      'VOLUNTEER',
      now,
    );
    await ports.incidents.apply(change);
    return next;
  });
  await scheduleAll(ports, timers);
}

// ------------------------------------------------------------------ timers (idempotent)

function currentAttempt(aggregate: IncidentAggregate, task: TimerTask): PlaceRecord | null {
  const place = task.userId ? findPlace(aggregate, task.userId) : undefined;
  return place && place.attemptId === task.attemptId ? place : null;
}

/** 15 minutes after accepting, still not started: the place goes back (DEL-2). */
export async function expireUnstartedPlace(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[] | null> => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate) return null;
    const place = currentAttempt(aggregate, task);
    if (place?.state !== 'ASSIGNED') return null; // started, released or a newer attempt
    const { change, timers: next } = returnPlaceChange(
      aggregate,
      place.userId,
      'TIMED_OUT',
      'NOT_STARTED_IN_TIME',
      'SYSTEM',
      now,
    );
    await ports.incidents.apply(change);
    return next;
  });
  if (!timers) return false;
  await scheduleAll(ports, timers);
  return true;
}

/** The arrival time has passed and the volunteer hasn't said "I'm here": ask them (DEL-2). */
export async function askForCheckIn(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[] | null> => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate) return null;
    const place = currentAttempt(aggregate, task);
    const isDue =
      place?.state === 'IN_PROGRESS' &&
      place.arrivedAt === null &&
      place.checkInSeq === task.checkInSeq &&
      place.checkInAskedAt === null;
    if (!place || !isDue) return null;
    const { incident } = aggregate;
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, updatedAt: now.toISOString() },
      places: [{ ...place, checkInAskedAt: now.toISOString() }],
      event: newEvent(incident, now, {
        type: 'CHECK_IN_ASKED',
        to: incident.state,
        reason: 'VOLUNTEER_ACTION',
        actorRole: 'SYSTEM',
      }),
    });
    return [
      {
        task: { ...task, kind: 'CHECK_IN_EXPIRE' },
        dueAt: addMs(now, scaledMs(CHECK_IN_REPLY_MINUTES, ports.timeScale)),
      },
    ];
  });
  if (!timers) return false;
  await scheduleAll(ports, timers);
  return true;
}

/** No answer 10 minutes after the check-in question: the place goes back (DEL-2). */
export async function expireSilentPlace(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  const timers = await retryOnConflict(async (): Promise<PendingTimer[] | null> => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate) return null;
    const place = currentAttempt(aggregate, task);
    const isSilent =
      place?.state === 'IN_PROGRESS' &&
      place.arrivedAt === null &&
      place.checkInSeq === task.checkInSeq &&
      place.checkInAskedAt !== null;
    if (!place || !isSilent) return null;
    const { change, timers: next } = returnPlaceChange(
      aggregate,
      place.userId,
      'TIMED_OUT',
      'NO_CHECK_IN_REPLY',
      'SYSTEM',
      now,
    );
    await ports.incidents.apply(change);
    return next;
  });
  if (!timers) return false;
  await scheduleAll(ports, timers);
  return true;
}
