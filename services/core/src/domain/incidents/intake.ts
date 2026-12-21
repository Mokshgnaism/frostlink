// POST /reports: a report becomes an incident at once (plan D8: no duplicate check yet).
// REP-1…REP-7, SAF-3. The exact point goes only to SecureLocations; META keeps a snapped one.
import type { AreaRecord, IncidentRecord, UserRecord } from '@frostlink/backend';
import {
  MAX_OPEN_REPORTS,
  ROUNDED_LOCATION_STEP,
  defaultPlaces,
  haversineMetres,
  jobTypeFor,
  newUlid,
  roundLatLng,
  type CreateReportRequest,
  type LatLng,
  type ReportReceipt,
} from '@frostlink/shared';
import type { IncidentPorts } from './ports.ts';
import { newEvent } from './rules.ts';
import { toSummary } from './views.ts';

/** The area that contains the point, else the nearest one (then `isOutside`). */
export function chooseArea(
  areas: readonly AreaRecord[],
  point: LatLng | undefined,
): { area: AreaRecord; isOutside: boolean } | null {
  if (areas.length === 0) return null;
  // No point (GPS denied, no pin): the first area; the landmark says where (plan D7, REP-3).
  if (!point) return { area: areas[0] as AreaRecord, isOutside: false };
  const byDistance = areas
    .map((area) => ({ area, distanceM: haversineMetres(point, area.centre) }))
    .sort((a, b) => a.distanceM - b.distanceM);
  const inside = byDistance.find(({ area, distanceM }) => distanceM <= area.radiusM);
  if (inside) return { area: inside.area, isOutside: false };
  return { area: (byDistance[0] as { area: AreaRecord }).area, isOutside: true };
}

/** Creates the incident for a report and starts looking for volunteers. */
export async function submitReport(
  ports: IncidentPorts,
  reporter: UserRecord,
  request: CreateReportRequest,
  now: Date,
): Promise<ReportReceipt> {
  const chosen = chooseArea(await ports.areas.list(), request.location.point);
  if (!chosen) throw new Error('No pilot area is configured');
  const nowIso = now.toISOString();
  const isHelp = request.type === 'HELP';
  // REP-5: YES or NOT_SURE marks it sensitive.
  const sensitive = isHelp && request.sensitive !== 'NO';
  const incident: IncidentRecord = {
    incidentId: newUlid(now),
    areaId: chosen.area.areaId,
    type: request.type,
    category: request.category,
    jobType: jobTypeFor(request.type, request.category),
    sensitive,
    // 21 Dec, at the humans' request: FrostLink works anywhere. A report outside every pilot
    // area is still searched (volunteers within 30 km); it keeps the nearest area for managers.
    state: 'OPEN',
    version: 1,
    placesTotal: defaultPlaces(request.type, request.category, sensitive),
    placesTaken: 0,
    leadId: null,
    reporterId: reporter.userId,
    roundedLocation: request.location.point
      ? roundLatLng(request.location.point, ROUNDED_LOCATION_STEP)
      : null,
    needBy: isHelp ? new Date(request.needBy).toISOString() : null,
    searchEpisode: 1,
    searchStartedAt: nowIso,
    excluded: [],
    unconfirmed: false,
    report: {
      quantity: isHelp ? request.quantity : null,
      people: isHelp ? request.people : null,
      description: request.description ?? null,
      hurtOrTrapped: isHelp ? null : request.hurtOrTrapped,
      stillHappening: isHelp ? null : request.stillHappening,
      reporterStaying: isHelp ? request.reporterStaying : null,
      photoKey: request.photoKey ?? null,
    },
    outcome: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    closedAt: null,
    locationRelease: null,
  };
  const event = newEvent({ ...incident, state: 'OPEN' }, now, {
    type: 'INCIDENT_CREATED',
    to: incident.state,
    reason: chosen.isOutside ? 'OUTSIDE_AREAS' : 'REPORTED',
    actorRole: 'REPORTER',
    actorId: reporter.userId,
  });
  event.from = null;

  await ports.incidents.create({
    incident,
    location: {
      incidentId: incident.incidentId,
      point: request.location.point ?? null,
      accuracyM: request.location.accuracyM ?? null,
      source: request.location.source,
      landmark: request.location.landmark,
      meetingPoint: isHelp ? (request.meetingPoint ?? null) : null,
      reporterStaying: isHelp ? request.reporterStaying : null,
    },
    // REP-7: three open reports per account; disasters are exempt.
    reporter: {
      userId: reporter.userId,
      op: 'OPEN_REPORT',
      limit: request.type === 'DISASTER' ? null : MAX_OPEN_REPORTS,
    },
    event,
  });

  if (incident.state === 'OPEN') {
    await ports.timers.schedule(
      { kind: 'SEARCH_WAVE', incidentId: incident.incidentId, episode: 1, wave: 1 },
      now,
    );
  }
  if (incident.needBy) {
    await ports.timers.schedule(
      { kind: 'NEED_BY', incidentId: incident.incidentId },
      new Date(incident.needBy),
    );
  }
  return { reportId: incident.incidentId, incident: toSummary(incident) };
}
