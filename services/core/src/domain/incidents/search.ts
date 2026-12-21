// The search: offers in three widening waves, then escalation (design §6.3; MAT-1, MAT-2).
// Each wave is a timer carrying its episode; a wave from an older episode does nothing.
import type { IncidentRecord, OfferRecord } from '@frostlink/backend';
import type { IncidentAggregate } from '@frostlink/backend';
import {
  DUTY_CELL_PRECISION,
  ESCALATE_AFTER_MINUTES,
  dutyCellKey,
  geohashesCovering,
  OFFERS_PER_WAVE,
  SEARCHING_STATES,
  SEARCH_WAVES_KM,
  WAVE_INTERVAL_MINUTES,
  scaledMs,
  type TimerTask,
} from '@frostlink/shared';
import type { IncidentPorts } from './ports.ts';
import { addMs, newEvent, offerDistance, retryOnConflict } from './rules.ts';

function isSearchCurrent(incident: IncidentRecord, episode: number | undefined): boolean {
  return (
    SEARCHING_STATES.includes(incident.state) &&
    incident.searchEpisode === episode &&
    incident.placesTaken < incident.placesTotal
  );
}

/**
 * The nearest eligible on-duty volunteers within `waveKm` of the report, not yet offered
 * (MAT-1, MAT-2). Reads only the duty cells near the report (21 Dec: works anywhere). A report
 * with no point is searched around its area's centre.
 */
export async function nearestVolunteers(
  ports: IncidentPorts,
  aggregate: IncidentAggregate,
  waveKm: number,
  now: Date,
  limit: number,
): Promise<{ userId: string; distanceM: number | null }[]> {
  const { incident } = aggregate;
  const centre =
    incident.roundedLocation ??
    (await ports.areas.list()).find((area) => area.areaId === incident.areaId)?.centre ??
    null;
  if (!centre) return [];
  const cells = geohashesCovering(centre, waveKm * 1000, DUTY_CELL_PRECISION).map(dutyCellKey);
  const pool = await ports.volunteers.onDutyInCells(cells, now);
  const unique = [...new Map(pool.map((user) => [user.userId, user])).values()];
  return unique
    .flatMap((user) => {
      const fit = offerDistance(user, aggregate, waveKm, now);
      return fit ? [{ userId: user.userId, distanceM: fit.distanceM }] : [];
    })
    .sort((a, b) => (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity))
    .slice(0, limit);
}

/** Offers the incident to the nearest volunteers not yet offered, within this wave's radius. */
export async function runSearchWave(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<{ offered: number } | null> {
  const wave = task.wave ?? 1;
  const waveKm: number = SEARCH_WAVES_KM[wave - 1] ?? SEARCH_WAVES_KM[2];
  const result = await retryOnConflict(async () => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate || !isSearchCurrent(aggregate.incident, task.episode)) return null;
    const { incident } = aggregate;
    // MAT-2: nearest first; unknown distances after known ones.
    const chosen = await nearestVolunteers(ports, aggregate, waveKm, now, OFFERS_PER_WAVE);

    const offers: OfferRecord[] = chosen.map(({ userId, distanceM }) => ({
      incidentId: incident.incidentId,
      userId,
      episode: incident.searchEpisode,
      wave,
      sentAt: now.toISOString(),
      outcome: 'PENDING',
      distanceM,
    }));
    const event = newEvent(incident, now, {
      type: offers.length > 0 ? 'OFFERS_SENT' : 'SEARCH_FOUND_NOBODY',
      to: incident.state,
      reason: 'WAVE',
      actorRole: 'SYSTEM',
    });
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, updatedAt: now.toISOString() },
      offers,
      event,
    });
    return { offered: offers.length, incident };
  });
  if (!result) return null;

  // The next step is timed from the start of this search, not from now (waves at 0, 10, 20 min).
  const started = new Date(result.incident.searchStartedAt);
  if (wave < SEARCH_WAVES_KM.length) {
    await ports.timers.schedule(
      { ...task, wave: wave + 1 },
      addMs(started, scaledMs(WAVE_INTERVAL_MINUTES * wave, ports.timeScale)),
    );
  } else {
    await ports.timers.schedule(
      { kind: 'ESCALATE_IF_UNFILLED', incidentId: task.incidentId, episode: task.episode ?? 1 },
      addMs(started, scaledMs(ESCALATE_AFTER_MINUTES, ports.timeScale)),
    );
  }
  return { offered: result.offered };
}

/**
 * 30 minutes after a search started: if nobody holds a place, the incident goes to the managers
 * (OPEN → ESCALATED). A partly filled incident is not escalated (design §15 #5).
 */
export async function escalateIfUnfilled(
  ports: IncidentPorts,
  task: TimerTask,
  now: Date,
): Promise<boolean> {
  return retryOnConflict(async () => {
    const aggregate = await ports.incidents.get(task.incidentId);
    if (!aggregate) return false;
    const { incident } = aggregate;
    if (incident.state !== 'OPEN' || incident.searchEpisode !== task.episode) return false;
    await ports.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, state: 'ESCALATED', updatedAt: now.toISOString() },
      event: newEvent(incident, now, {
        type: 'INCIDENT_ESCALATED',
        to: 'ESCALATED',
        reason: 'NOBODY_ACCEPTED',
        actorRole: 'SYSTEM',
      }),
    });
    return true;
  });
}
