// Pure rules of the incident engine: no I/O. Every use case is built from these.
import {
  hasLiveApproval,
  type IncidentAggregate,
  type IncidentEventRecord,
  type IncidentRecord,
  type PlaceRecord,
  type UserRecord,
} from '@frostlink/backend';
import {
  DomainError,
  HELD_PLACE_STATES,
  haversineMetres,
  isDomainError,
  newUlid,
  type ActorRole,
  type EventReason,
  type IncidentEventType,
  type IncidentState,
} from '@frostlink/shared';

/** Places that count against placesTotal (ASSIGNED or IN_PROGRESS). */
export function heldPlaces(places: readonly PlaceRecord[]): PlaceRecord[] {
  return places.filter((place) => HELD_PLACE_STATES.includes(place.state));
}

/**
 * The incident's state from its places (design §6.4): IN_PROGRESS if any place is in progress,
 * ASSIGNED if any is held, OPEN if none is.
 */
export function stateFromPlaces(places: readonly PlaceRecord[]): IncidentState {
  const held = heldPlaces(places);
  if (held.some((place) => place.state === 'IN_PROGRESS')) return 'IN_PROGRESS';
  if (held.length > 0) return 'ASSIGNED';
  return 'OPEN';
}

/** The earliest remaining holder becomes the lead (requirements: "the next earliest"). */
export function nextLeadId(places: readonly PlaceRecord[]): string | null {
  const held = heldPlaces(places).sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1));
  return held[0]?.userId ?? null;
}

export function hasTrustedHolder(places: readonly PlaceRecord[]): boolean {
  return heldPlaces(places).some((place) => place.isTrusted);
}

export function findPlace(aggregate: IncidentAggregate, userId: string): PlaceRecord | undefined {
  return aggregate.places.find((place) => place.userId === userId);
}

/** Replaces or adds a place in a list, by user. */
export function withPlace(places: readonly PlaceRecord[], next: PlaceRecord): PlaceRecord[] {
  return [...places.filter((place) => place.userId !== next.userId), next];
}

/**
 * Whether a volunteer may be offered this incident in a wave of `waveKm`, and how far they are
 * (design §6.3 step 2; MAT-1, VOL-1, VOL-2, TRU-1). Returns null when they may not.
 * The distance is from the duty base to the incident's ROUNDED position: the search never reads
 * the exact point (rule 2), so it is good to about ±300 m. Unknown position → distance null.
 */
export function offerDistance(
  user: UserRecord,
  aggregate: IncidentAggregate,
  waveKm: number,
  now: Date,
): { distanceM: number | null } | null {
  const { incident } = aggregate;
  if (user.suspended || !hasLiveApproval(user, now)) return null;
  // 21 Dec: no pilot-area check. Any approved volunteer within the wave's radius qualifies,
  // but deliveries (HELP) only go to volunteers a manager made delivery partners.
  if (incident.type === 'HELP' && !user.deliveryPartner) return null;
  if (!user.approvalJobTypes.includes(incident.jobType)) return null;
  // An empty "offers now" list means everything the volunteer is approved for (plan D6).
  if (user.offersNow.length > 0 && !user.offersNow.includes(incident.jobType)) return null;
  if (user.onDutyUntil === null || user.onDutyUntil <= now.toISOString()) return null;
  if (user.activeIncidentId !== null) return null;
  if (user.userId === incident.reporterId) return null;
  if (incident.excluded.includes(user.userId)) return null;
  if (aggregate.offers.some((offer) => offer.userId === user.userId)) return null;
  if (!incident.roundedLocation || !user.dutyBase) return { distanceM: null };
  const distanceM = Math.round(haversineMetres(user.dutyBase, incident.roundedLocation));
  // Up to MATCH_RADIUS_KM from the report, whatever the volunteer's old travel setting.
  return distanceM <= waveKm * 1000 ? { distanceM } : null;
}

export function newEvent(
  incident: IncidentRecord,
  now: Date,
  fields: {
    type: IncidentEventType;
    to: IncidentState | null;
    reason: EventReason;
    actorRole: ActorRole;
    actorId?: string | null;
    note?: string | null;
  },
): IncidentEventRecord {
  return {
    eventId: newUlid(now),
    incidentId: incident.incidentId,
    type: fields.type,
    at: now.toISOString(),
    actorId: fields.actorId ?? null,
    actorRole: fields.actorRole,
    from: incident.state,
    to: fields.to,
    reason: fields.reason,
    note: fields.note ?? null,
    notify: [],
  };
}

export const MAX_ATTEMPTS = 6;

/**
 * Runs `attempt` again when another change won the race for the same incident (design D1).
 * Each attempt re-reads the incident, so the rules are always checked against fresh state.
 */
export async function retryOnConflict<T>(attempt: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await attempt();
    } catch (error) {
      if (!isDomainError(error) || error.code !== 'CONFLICT' || tries >= MAX_ATTEMPTS) throw error;
    }
  }
}

export function notFound(): DomainError {
  return new DomainError('NOT_FOUND', 'No such incident');
}

export function invalidState(current: IncidentState): DomainError {
  return new DomainError('INVALID_STATE', `Not possible while the incident is ${current}`, {
    details: { current },
  });
}

export function addMs(now: Date, ms: number): Date {
  return new Date(now.getTime() + ms);
}
