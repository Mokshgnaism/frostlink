// Live tracking (21 Dec, at the humans' request, Swiggy-style). From the moment a delivery
// partner picks up an order until it is delivered, their phone shares where it is, and the
// reporter sees them move on a map with the time left. Rules:
// - Only the partner holding a place may share, and only while the place is held.
// - Only the reporter, the partner themselves and the area's managers may see it.
// - Positions are rounded to ~10 m; older than LIVE_POSITION_STALE_MINUTES they are not shown.
// - The reporter's own spot (the destination) is returned to the reporter only. The partner
//   reads it through GET /location, with its checks and the access log (rule 2, TRU-5).
// Lives in the location function: the only HTTP function that may read SecureLocations.
import type {
  IncidentAggregate,
  LivePositionStore,
  PlaceRecord,
  UserRecord,
} from '@frostlink/backend';
import {
  DELIVERY_SPEED_KMH,
  DomainError,
  LIVE_POSITION_STALE_MINUTES,
  ROAD_FACTOR,
  haversineMetres,
  roundLatLng,
  type LivePosition,
  type LiveTracking,
} from '@frostlink/shared';
import type { LocationPorts } from './location.ts';
import { notFound } from './rules.ts';

export interface TrackingPorts extends LocationPorts {
  live: LivePositionStore;
}

const LIVE_ROUNDING_DEGREES = 0.0001; // ~10 m
const HELD = new Set(['ASSIGNED', 'IN_PROGRESS']);

/** The place being tracked: the lead's, else the earliest held. */
function trackedPlace(aggregate: IncidentAggregate): PlaceRecord | null {
  const held = aggregate.places.filter((place) => HELD.has(place.state));
  return (
    held.find((place) => place.userId === aggregate.incident.leadId) ??
    held.sort((a, b) => a.takenAt.localeCompare(b.takenAt))[0] ??
    null
  );
}

/** Minutes to cover a straight-line distance by road at city riding speed. */
export function etaMinutes(distanceM: number): number {
  const roadKm = (distanceM / 1000) * ROAD_FACTOR;
  return Math.max(1, Math.ceil((roadKm / DELIVERY_SPEED_KMH) * 60));
}

/** PUT /incidents/{id}/tracking: the partner's phone reports where it is. */
export async function shareLivePosition(
  ports: TrackingPorts,
  user: UserRecord,
  incidentId: string,
  request: LivePosition,
  now: Date,
): Promise<void> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  const place = aggregate.places.find((candidate) => candidate.userId === user.userId);
  if (!place || !HELD.has(place.state) || !HELD.has(aggregate.incident.state)) {
    throw new DomainError('INVALID_STATE', 'Share your location only while delivering');
  }
  await ports.live.putLivePosition({
    incidentId,
    userId: user.userId,
    point: roundLatLng(request.point, LIVE_ROUNDING_DEGREES),
    accuracyM: request.accuracyM ?? null,
    at: now.toISOString(),
  });
}

/** GET /incidents/{id}/tracking: the map, the pick-up time and the time left. */
export async function getLiveTracking(
  ports: TrackingPorts,
  user: UserRecord,
  incidentId: string,
  now: Date,
): Promise<LiveTracking> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  const { incident } = aggregate;
  const isReporter = incident.reporterId === user.userId;
  const isManager =
    user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(incident.areaId));
  const own = aggregate.places.find((place) => place.userId === user.userId);
  const isPartner = own !== undefined && HELD.has(own.state);
  if (!isReporter && !isManager && !isPartner) throw notFound();

  const place = isPartner ? own : trackedPlace(aggregate);
  if (!place || !HELD.has(incident.state)) {
    throw new DomainError('INVALID_STATE', 'Nobody is delivering this right now');
  }
  const live = await ports.live.getLivePosition(incidentId, place.userId);
  const fresh =
    live && now.getTime() - Date.parse(live.at) <= LIVE_POSITION_STALE_MINUTES * 60_000
      ? live
      : null;
  // The distance needs the destination, which only this function may read (rule 2).
  const location = await ports.locations.getLocation(incidentId);
  const destination = location?.point ?? null;
  const distanceM =
    fresh && destination ? Math.round(haversineMetres(fresh.point, destination)) : null;
  const promised =
    place.eta !== null
      ? Math.max(1, Math.ceil((Date.parse(place.eta) - now.getTime()) / 60_000))
      : null;
  return {
    pickedAt: place.takenAt,
    startedAt: place.startedAt,
    partner: {
      displayName: place.displayName,
      point: fresh?.point ?? null,
      at: fresh?.at ?? null,
    },
    destination: isReporter ? destination : null,
    distanceM,
    etaMinutes: distanceM !== null ? etaMinutes(distanceM) : promised,
  };
}
