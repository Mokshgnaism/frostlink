import {
  DUTY_CELL_PRECISION,
  dutyCellKey,
  geohashEncode,
  isDomainError,
  type DomainError,
} from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { submitReport } from './intake.ts';
import { cancelIncident, confirmIncident, finishIncident } from './outcome.ts';
import { acceptPlace, checkIn, declineOffer, releasePlace, startPlace } from './places.ts';
import { newEvent } from './rules.ts';
import {
  AREA_ID,
  CENTRE,
  REPORTER_ID,
  addVolunteer,
  createWorld,
  helpReport,
  type World,
} from './test-world.ts';
import { getIncidentDetail, listIncidents } from './views.ts';

/** At TIME_SCALE 60, one requirement minute is one real second. */
const MIN = 1000;

async function report(world: World, overrides = {}): Promise<string> {
  const receipt = await submitReport(
    world.ports,
    world.user(REPORTER_ID),
    helpReport(overrides),
    world.now,
  );
  await world.advance(0); // wave 1 fires at once
  return receipt.incident.incidentId;
}

async function errorOf(promise: Promise<unknown>): Promise<DomainError> {
  const error: unknown = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  if (!isDomainError(error)) throw new Error(`Expected a DomainError, got ${String(error)}`);
  return error;
}

async function stored(world: World, incidentId: string) {
  const aggregate = await world.incidents.get(incidentId);
  if (!aggregate) throw new Error('missing incident');
  return aggregate;
}

function offeredTo(aggregate: Awaited<ReturnType<typeof stored>>): string[] {
  return aggregate.offers.map((offer) => offer.userId);
}

describe('reporting (REP-*, SAF-3)', () => {
  it('REP-1: a help report becomes an OPEN incident with one place', async () => {
    const world = createWorld();
    const id = await report(world);
    const { incident } = await stored(world, id);
    expect(incident.state).toBe('OPEN');
    expect(incident.placesTotal).toBe(1);
    expect(incident.jobType).toBe('BLANKETS');
  });

  it('REP-5: "not sure" marks it sensitive, which gives it two places', async () => {
    const world = createWorld();
    const id = await report(world, { sensitive: 'NOT_SURE' });
    const { incident } = await stored(world, id);
    expect(incident.sensitive).toBe(true);
    expect(incident.placesTotal).toBe(2);
  });

  it('SAF-3: the incident keeps only a snapped position; the exact point is in SecureLocations', async () => {
    const world = createWorld();
    const id = await report(world);
    const { incident } = await stored(world, id);
    expect(incident.roundedLocation).toEqual({ lat: 23.815, lng: 86.44 });
    expect(JSON.stringify(incident)).not.toContain(String(CENTRE.lat));
    expect(world.incidents.locations.get(id)?.point).toEqual(CENTRE);
  });

  it('REP-7: a fourth open report is refused; a disaster is exempt', async () => {
    const world = createWorld();
    for (let index = 0; index < 3; index += 1) await report(world);
    const refused = await errorOf(report(world));
    expect(refused.code).toBe('TOO_MANY_OPEN_REPORTS');
    const disaster = await submitReport(
      world.ports,
      world.user(REPORTER_ID),
      {
        type: 'DISASTER',
        category: 'FIRE',
        description: 'A hut is on fire near the market gate',
        hurtOrTrapped: 'NOT_SURE',
        stillHappening: 'YES',
        location: { point: CENTRE, source: 'GPS', landmark: 'Market gate' },
      },
      world.now,
    );
    expect(disaster.incident.state).toBe('OPEN');
  });

  it('REP-3: a report without a point still works, with the landmark', async () => {
    const world = createWorld();
    const id = await report(world, {
      location: { source: 'NONE', landmark: 'Behind the library canteen' },
    });
    const { incident } = await stored(world, id);
    expect(incident.roundedLocation).toBeNull();
    expect(incident.areaId).toBe(AREA_ID);
  });

  it('21 Dec: a report far from every pilot area still finds volunteers within 30 km', async () => {
    const world = createWorld();
    const delhi = { lat: 28.61, lng: 77.2 };
    const near = addVolunteer(world, 1, 0, {
      dutyBase: { lat: delhi.lat + 0.05, lng: delhi.lng }, // about 5.6 km north
      dutyArea: dutyCellKey(
        geohashEncode({ lat: delhi.lat + 0.05, lng: delhi.lng }, DUTY_CELL_PRECISION),
      ),
    });
    addVolunteer(world, 2, 0, {
      dutyBase: { lat: delhi.lat + 0.4, lng: delhi.lng }, // about 45 km: too far
      dutyArea: dutyCellKey(
        geohashEncode({ lat: delhi.lat + 0.4, lng: delhi.lng }, DUTY_CELL_PRECISION),
      ),
    });
    const id = await report(world, {
      location: { point: delhi, source: 'GPS', landmark: 'Delhi' },
    });
    const { incident } = await stored(world, id);
    expect(incident.state).toBe('OPEN');
    expect(offeredTo(await stored(world, id))).toEqual([near]);
    await world.advance(30 * MIN); // every wave, up to 30 km: the far one is never asked
    expect(offeredTo(await stored(world, id))).toEqual([near]);
  });
});

describe('offers (MAT-1, MAT-2, waves)', () => {
  it('MAT-1: applicants, suspended, off-duty, unapproved jobs and the reporter get no offer', async () => {
    const world = createWorld();
    const ok = addVolunteer(world, 1, 1);
    addVolunteer(world, 2, 1, { volunteerStatus: 'APPLICANT', approvalExpiresAt: null });
    addVolunteer(world, 3, 1, { suspended: true });
    addVolunteer(world, 4, 1, { onDutyUntil: null, dutyArea: null });
    addVolunteer(world, 5, 1, { approvalJobTypes: ['FOOD'] });
    addVolunteer(world, 6, 1, { offersNow: ['FOOD'] });
    addVolunteer(world, 7, 1, { approvalExpiresAt: '2026-12-01T00:00:00.000Z' });
    const id = await report(world);
    expect(offeredTo(await stored(world, id))).toEqual([ok]);
  });

  it('MAT-2: the first wave offers the nearest 5 within 2 km, nearest first', async () => {
    const world = createWorld();
    const ids = [1.5, 0.3, 1.0, 0.6, 1.2, 0.9, 4].map((km, index) =>
      addVolunteer(world, index + 1, km),
    );
    const id = await report(world);
    const offers = (await stored(world, id)).offers.sort(
      (a, b) => (a.distanceM ?? 0) - (b.distanceM ?? 0),
    );
    expect(offers.map((offer) => offer.userId)).toEqual([ids[1], ids[3], ids[5], ids[2], ids[4]]);
  });

  it('test 10: nobody accepts, the search widens twice, then the incident is escalated', async () => {
    const world = createWorld();
    // 21 Dec waves: 10 km, then 20 km, then 30 km.
    const near = addVolunteer(world, 1, 5);
    const middle = addVolunteer(world, 2, 15);
    const far = addVolunteer(world, 3, 25);
    const id = await report(world);
    expect(offeredTo(await stored(world, id))).toEqual([near]);
    await world.advance(10 * MIN);
    expect(offeredTo(await stored(world, id))).toEqual([near, middle]);
    await world.advance(10 * MIN);
    expect(offeredTo(await stored(world, id))).toEqual([near, middle, far]);
    expect((await stored(world, id)).incident.state).toBe('OPEN');
    await world.advance(10 * MIN);
    expect((await stored(world, id)).incident.state).toBe('ESCALATED');
    const types = (await world.incidents.timeline(id)).map((event) => event.type);
    expect(types).toEqual([
      'INCIDENT_CREATED',
      'OFFERS_SENT',
      'OFFERS_SENT',
      'OFFERS_SENT',
      'INCIDENT_ESCALATED',
    ]);
  });
});

describe('places (MAT-3…MAT-5, TRU-1, TRU-6, SAF-2)', () => {
  it('MAT-3: five accept three places together; exactly three succeed', async () => {
    const world = createWorld();
    const volunteers = [1, 2, 3, 4, 5].map((n) => addVolunteer(world, n, 0.5 + n / 10));
    const id = await report(world);
    const { incident } = await stored(world, id);
    // A manager would set three places (MAN-2); here the test sets them directly.
    await world.incidents.apply({
      expected: { state: incident.state, version: incident.version },
      next: { ...incident, placesTotal: 3 },
      event: newEvent(incident, world.now, {
        type: 'PLACES_CHANGED',
        to: incident.state,
        reason: 'MANAGER_DECISION',
        actorRole: 'MANAGER',
      }),
    });
    const results = await Promise.allSettled(
      volunteers.map((userId) => acceptPlace(world.ports, world.user(userId), id, {}, world.now)),
    );
    const refused = results.filter((result) => result.status === 'rejected');
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
    expect(refused.map((result) => (result.reason as DomainError).code).sort()).toEqual([
      'PLACES_FULL',
      'PLACES_FULL',
    ]);
    expect((await stored(world, id)).incident.placesTaken).toBe(3);
    expect(world.incidents.conflicts).toBeGreaterThan(0); // the races really happened
  });

  it('MAT-4: one dropout reopens exactly one place, even if repeated', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const b = addVolunteer(world, 2, 0.7);
    const id = await report(world, { category: 'TRANSPORT' }); // two places
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await acceptPlace(world.ports, world.user(b), id, {}, world.now);
    await releasePlace(world.ports, world.user(a), id, world.now);
    const repeat = await errorOf(releasePlace(world.ports, world.user(a), id, world.now));
    expect(repeat.code).toBe('NOT_YOUR_PLACE');
    const { incident } = await stored(world, id);
    expect(incident.placesTaken).toBe(1);
    expect(incident.state).toBe('ASSIGNED');
    expect(incident.leadId).toBe(b); // the next earliest takes over as lead
    expect(world.user(a).activeIncidentId).toBeNull();
  });

  it('MAT-5: a volunteer with an active incident cannot accept a second', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    // Both reports arrive before A accepts, so A holds an offer for each.
    const first = await report(world);
    const second = await report(world);
    expect(offeredTo(await stored(world, second))).toEqual([a]);
    await acceptPlace(world.ports, world.user(a), first, {}, world.now);
    const refused = await errorOf(acceptPlace(world.ports, world.user(a), second, {}, world.now));
    expect(refused.code).toBe('ALREADY_ACTIVE');
    // Even with a stale profile (read before the first accept), the transaction refuses it.
    const stale = { ...world.user(a), activeIncidentId: null };
    const raced = await errorOf(acceptPlace(world.ports, stale, second, {}, world.now));
    expect(raced.code).toBe('ALREADY_ACTIVE');
    // And a third report, made while A is busy, is never offered to A.
    const third = await report(world);
    expect(offeredTo(await stored(world, third))).toEqual([]);
  });

  it('TRU-4: a volunteer suspended after the offer cannot accept (checked in the transaction)', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    const before = world.user(a);
    world.users.users.set(a, { ...before, suspended: true });
    const refused = await errorOf(acceptPlace(world.ports, before, id, {}, world.now));
    expect(refused.code).toBe('ALREADY_ACTIVE');
    expect((await stored(world, id)).incident.placesTaken).toBe(0);
  });

  it('TRU-6: on a sensitive incident the last place is kept for a Trusted volunteer', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const b = addVolunteer(world, 2, 0.6);
    const trusted = addVolunteer(world, 3, 0.7, { volunteerStatus: 'TRUSTED' });
    const id = await report(world, { sensitive: 'YES' });
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    const refused = await errorOf(acceptPlace(world.ports, world.user(b), id, {}, world.now));
    expect(refused.code).toBe('LAST_PLACE_FOR_TRUSTED');
    await acceptPlace(world.ports, world.user(trusted), id, {}, world.now);
    expect((await stored(world, id)).incident.placesTaken).toBe(2);
  });

  it('SAF-2: accepting a hazard needs the safety rules confirmed', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const receipt = await submitReport(
      world.ports,
      world.user(REPORTER_ID),
      {
        type: 'ROAD_BLOCK',
        category: 'FALLEN_OBJECT',
        description: 'A pole and its wires are down across the road',
        hurtOrTrapped: 'NO',
        stillHappening: 'YES',
        location: { point: CENTRE, source: 'GPS', landmark: 'Gate 2' },
      },
      world.now,
    );
    await world.advance(0);
    const id = receipt.incident.incidentId;
    const refused = await errorOf(acceptPlace(world.ports, world.user(a), id, {}, world.now));
    expect(refused.field).toBe('body.safetyConfirmed');
    await acceptPlace(world.ports, world.user(a), id, { safetyConfirmed: true }, world.now);
  });
});

describe('the whole loop', () => {
  it('test 2: report, accept, start, arrive, finish and confirm', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await startPlace(world.ports, world.user(a), id, { etaMinutes: 10 }, world.now);
    await world.advance(5 * MIN);
    await checkIn(world.ports, world.user(a), id, { arrived: true }, world.now);
    await finishIncident(
      world.ports,
      world.user(a),
      id,
      { kind: 'DELIVERY', quantityDelivered: 4 },
      world.now,
    );
    expect(world.user(a).activeIncidentId).toBeNull();
    await confirmIncident(world.ports, world.user(REPORTER_ID), id, { received: true }, world.now);
    const { incident } = await stored(world, id);
    expect(incident.state).toBe('RESOLVED');
    expect(world.user(REPORTER_ID).openReports).toBe(0);
    expect(world.user(a).confirmedJobs).toBe(1);
    // Every later timer (check-in, start deadline) is now stale and changes nothing.
    await world.advance(24 * 60 * MIN);
    expect((await stored(world, id)).incident.state).toBe('RESOLVED');
  });

  it('21 Dec: declining asks the next nearest volunteer at once; the decliner is never asked again', async () => {
    const world = createWorld();
    const volunteers = [1, 2, 3, 4, 5, 6].map((n) => addVolunteer(world, n, n)); // 1…6 km
    const id = await report(world);
    expect(offeredTo(await stored(world, id))).toEqual(volunteers.slice(0, 5)); // 5 per wave
    const first = volunteers[0] ?? '';
    await declineOffer(world.ports, world.user(first), id, world.now);
    const after = await stored(world, id);
    expect(offeredTo(after)).toContain(volunteers[5]); // the sixth, asked immediately
    expect(after.offers.find((offer) => offer.userId === first)?.outcome).toBe('DECLINED');
    expect(after.incident.excluded).toContain(first);
    expect(after.incident.declinedCount).toBe(1);
    await expect(
      acceptPlace(world.ports, world.user(first), id, {}, world.now),
    ).rejects.toMatchObject({ code: 'NOT_OFFERED' });
    await declineOffer(world.ports, world.user(first), id, world.now); // twice: no change
    expect((await stored(world, id)).incident.declinedCount).toBe(1);
    const types = (await world.incidents.timeline(id)).map((event) => event.type);
    expect(types).toContain('OFFER_DECLINED');
  });

  it('test 3 / DEL-2: A accepts and never starts; B gets it automatically and delivers', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const b = addVolunteer(world, 2, 15); // outside the first wave (10 km)
    const id = await report(world);
    expect(offeredTo(await stored(world, id))).toEqual([a]);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);

    await world.advance(15 * MIN); // 15 minutes without Start
    const afterTimeout = await stored(world, id);
    expect(afterTimeout.places.find((place) => place.userId === a)?.state).toBe('TIMED_OUT');
    expect(afterTimeout.incident.excluded).toContain(a);
    expect(afterTimeout.incident.state).toBe('OPEN');
    expect(world.user(a).activeIncidentId).toBeNull();

    // The new search has started; B is 15 km away, so the second wave (+10 min) reaches B.
    await world.advance(10 * MIN);
    expect(offeredTo(await stored(world, id))).toEqual([a, b]);
    await acceptPlace(world.ports, world.user(b), id, {}, world.now);
    await startPlace(world.ports, world.user(b), id, { etaMinutes: 5 }, world.now);
    await finishIncident(
      world.ports,
      world.user(b),
      id,
      { kind: 'DELIVERY', quantityDelivered: 4 },
      world.now,
    );
    await confirmIncident(world.ports, world.user(REPORTER_ID), id, { received: true }, world.now);
    expect((await stored(world, id)).incident.state).toBe('RESOLVED');

    const timeline = await world.incidents.timeline(id);
    const timedOut = timeline.find((event) => event.type === 'PLACE_TIMED_OUT');
    expect(timedOut).toMatchObject({ reason: 'NOT_STARTED_IN_TIME', from: 'ASSIGNED', to: 'OPEN' });
  });

  it('DEL-2: no answer to the check-in gives the place back; an answer keeps it', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await startPlace(world.ports, world.user(a), id, { etaMinutes: 10 }, world.now);
    await world.advance(10 * MIN); // arrival time: the check-in question
    expect((await stored(world, id)).places[0]?.checkInAskedAt).not.toBeNull();
    await checkIn(world.ports, world.user(a), id, { etaMinutes: 5 }, world.now);
    await world.advance(10 * MIN); // old deadline passes: nothing happens; new question asked
    expect((await stored(world, id)).places[0]?.state).toBe('IN_PROGRESS');
    await world.advance(10 * MIN); // no reply this time
    expect((await stored(world, id)).places[0]?.state).toBe('TIMED_OUT');
    expect((await stored(world, id)).incident.state).toBe('OPEN');
  });

  it('DEL-4: "not received" goes to the managers', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await startPlace(world.ports, world.user(a), id, { etaMinutes: 5 }, world.now);
    await finishIncident(
      world.ports,
      world.user(a),
      id,
      { kind: 'DELIVERY', quantityDelivered: 4 },
      world.now,
    );
    await confirmIncident(world.ports, world.user(REPORTER_ID), id, { received: false }, world.now);
    expect((await stored(world, id)).incident.state).toBe('ESCALATED');
  });

  it('12 hours without an answer resolves it, marked unconfirmed', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await startPlace(world.ports, world.user(a), id, { etaMinutes: 5 }, world.now);
    await checkIn(world.ports, world.user(a), id, { arrived: true }, world.now);
    await finishIncident(
      world.ports,
      world.user(a),
      id,
      { kind: 'DELIVERY', quantityDelivered: 3 },
      world.now,
    );
    await world.advance(12 * 60 * MIN);
    const { incident } = await stored(world, id);
    expect(incident.state).toBe('RESOLVED');
    expect(incident.unconfirmed).toBe(true);
  });

  it('DEL-3: only the lead finishes, and only with the right kind of outcome', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const b = addVolunteer(world, 2, 0.6);
    const id = await report(world, { category: 'TRANSPORT' });
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await acceptPlace(world.ports, world.user(b), id, {}, world.now);
    await startPlace(world.ports, world.user(b), id, { etaMinutes: 5 }, world.now);
    const notLead = await errorOf(
      finishIncident(
        world.ports,
        world.user(b),
        id,
        { kind: 'DELIVERY', quantityDelivered: 1 },
        world.now,
      ),
    );
    expect(notLead.code).toBe('NOT_LEAD');
    await startPlace(world.ports, world.user(a), id, { etaMinutes: 5 }, world.now);
    const wrongKind = await errorOf(
      finishIncident(
        world.ports,
        world.user(a),
        id,
        { kind: 'HAZARD', hazardState: 'CLEARED' },
        world.now,
      ),
    );
    expect(wrongKind.field).toBe('body.kind');
  });

  it('the reporter cancels; held places are released', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await cancelIncident(world.ports, world.user(REPORTER_ID), id, {}, world.now);
    expect((await stored(world, id)).incident.state).toBe('CANCELLED');
    expect(world.user(a).activeIncidentId).toBeNull();
    expect(world.user(REPORTER_ID).openReports).toBe(0);
  });
});

describe('what people see (STA-1, STA-2)', () => {
  it('STA-1: the timeline explains a reassignment, without naming anyone', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await world.advance(15 * MIN);
    const detail = await getIncidentDetail(world.ports, world.user(REPORTER_ID), id, world.now);
    expect(detail.timeline.map((entry) => entry.reason)).toContain('NOT_STARTED_IN_TIME');
    expect(JSON.stringify(detail)).not.toContain(a); // no user IDs leave the server
    expect(detail.actions).toEqual(['CANCEL']);
  });

  it('the volunteer sees their offer with a rough distance and an Accept button', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 1.3);
    const id = await report(world);
    const offers = await listIncidents(
      world.ports,
      world.user(a),
      { view: 'OFFERS', limit: 20 },
      world.now,
    );
    expect(offers.items[0]?.roughDistanceM).toBe(1000);
    const detail = await getIncidentDetail(world.ports, world.user(a), id, world.now);
    expect(detail.actions).toContain('ACCEPT');
  });

  it('Orders (21 Dec): an offer is PENDING until picked up, then ACCEPTED', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    const list = () =>
      listIncidents(world.ports, world.user(a), { view: 'OFFERS', limit: 20 }, world.now);
    expect((await list()).items[0]?.offerOutcome).toBe('PENDING');
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    expect((await list()).items[0]?.offerOutcome).toBe('ACCEPTED');
  });

  it('someone with no link to the incident gets NOT_FOUND', async () => {
    const world = createWorld();
    const id = await report(world);
    const stranger = addVolunteer(world, 9, 1, {
      volunteerStatus: 'APPLICANT',
      approvalExpiresAt: null,
    });
    const error = await errorOf(
      getIncidentDetail(world.ports, world.user(stranger), id, world.now),
    );
    expect(error.code).toBe('NOT_FOUND');
  });
});
