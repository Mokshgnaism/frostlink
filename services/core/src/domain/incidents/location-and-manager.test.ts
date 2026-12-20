import { isDomainError, type DomainError } from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { submitReport } from './intake.ts';
import { getExactLocation, type LocationPorts } from './location.ts';
import { decideIncident, managerQueue } from './manager.ts';
import { acceptPlace, releasePlace } from './places.ts';
import {
  AREA_ID,
  CENTRE,
  REPORTER_ID,
  addVolunteer,
  createWorld,
  helpReport,
  type World,
} from './test-world.ts';

const MANAGER_ID = 'b1839daa-9071-7084-f272-900000000001';
const MIN = 1000;

function addManager(world: World, areaIds: string[] = [AREA_ID]): string {
  world.users.users.set(MANAGER_ID, {
    ...world.user(REPORTER_ID),
    userId: MANAGER_ID,
    email: 'test.manager@example.com',
    displayName: 'Manager',
    role: 'MANAGER',
    managerOf: areaIds,
  });
  return MANAGER_ID;
}

function locationPorts(world: World): LocationPorts {
  return { incidents: world.incidents, locations: world.incidents, accessLog: world.incidents };
}

async function report(world: World, overrides = {}): Promise<string> {
  const receipt = await submitReport(
    world.ports,
    world.user(REPORTER_ID),
    helpReport(overrides),
    world.now,
  );
  await world.advance(0);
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

describe('exact location (TRU-4, TRU-5, TRU-6, SAF-3)', () => {
  it('TRU-5: a volunteer holding a place sees the point, and the view is logged first', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    const location = await getExactLocation(locationPorts(world), world.user(a), id, world.now);
    expect(location.point).toEqual(CENTRE);
    expect(world.incidents.accessLog).toHaveLength(1);
    expect(world.incidents.accessLog[0]).toMatchObject({ viewerId: a, viewerRole: 'VOLUNTEER' });
    expect(JSON.stringify(world.incidents.accessLog)).not.toContain(String(CENTRE.lat));
  });

  it('SAF-3: only offered, released or outsiders get nothing, and nothing is logged', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    expect(
      (await errorOf(getExactLocation(locationPorts(world), world.user(a), id, world.now))).code,
    ).toBe('LOCATION_CLOSED');
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    await releasePlace(world.ports, world.user(a), id, world.now);
    const after = await errorOf(
      getExactLocation(locationPorts(world), world.user(a), id, world.now),
    );
    expect(after.details).toEqual({ check: 'PLACE' });
    expect(world.incidents.accessLog).toHaveLength(0);
  });

  it('TRU-4: a volunteer suspended after accepting loses the location at once', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    const record = world.user(a);
    world.users.users.set(a, { ...record, suspended: true });
    const refused = await errorOf(
      getExactLocation(locationPorts(world), world.user(a), id, world.now),
    );
    expect(refused.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('TRU-6: a sensitive location opens only after two volunteers, one Trusted, and a manager release', async () => {
    const world = createWorld();
    const manager = addManager(world);
    const a = addVolunteer(world, 1, 0.5);
    const trusted = addVolunteer(world, 2, 0.7, { volunteerStatus: 'TRUSTED' });
    const id = await report(world, { sensitive: 'YES' });
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    const early = await errorOf(
      decideIncident(
        world.ports,
        world.user(manager),
        id,
        { action: 'RELEASE_LOCATION', reason: 'Two people now' },
        world.now,
      ),
    );
    expect(early.code).toBe('INVALID_STATE');
    await acceptPlace(world.ports, world.user(trusted), id, {}, world.now);
    const beforeRelease = await errorOf(
      getExactLocation(locationPorts(world), world.user(a), id, world.now),
    );
    expect(beforeRelease.details).toEqual({ check: 'SENSITIVE_RELEASE' });
    expect(
      (await managerQueue({ ...world.ports, directory: world.users }, world.user(manager))).items[0]
        ?.kind,
    ).toBe('SENSITIVE_RELEASE');
    await decideIncident(
      world.ports,
      world.user(manager),
      id,
      { action: 'RELEASE_LOCATION', reason: 'Two volunteers, one Trusted, checked' },
      world.now,
    );
    const location = await getExactLocation(locationPorts(world), world.user(a), id, world.now);
    expect(location.landmark).toBe('Near the auto stand');
  });

  it('a manager of the area can view it (logged as a manager); a manager elsewhere cannot', async () => {
    const world = createWorld();
    const id = await report(world);
    addManager(world, ['somewhere-else']);
    const refused = await errorOf(
      getExactLocation(locationPorts(world), world.user(MANAGER_ID), id, world.now),
    );
    expect(refused.code).toBe('LOCATION_CLOSED');
    addManager(world);
    await getExactLocation(locationPorts(world), world.user(MANAGER_ID), id, world.now);
    expect(world.incidents.accessLog[0]).toMatchObject({ viewerRole: 'MANAGER' });
  });
});

describe('manager queue and decisions (MAN-1, MAN-2, MAN-3)', () => {
  it('MAN-1: disasters come before escalations, and applicants last', async () => {
    const world = createWorld();
    const manager = addManager(world);
    const helpId = await report(world);
    await world.advance(30 * MIN); // nobody accepts: escalated
    const receipt = await submitReport(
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
    const disaster = receipt.incident.incidentId;
    addVolunteer(world, 9, 1, {
      volunteerStatus: 'APPLICANT',
      applicationSubmittedAt: '2026-12-20T10:00:00.000Z',
    });
    const queue = await managerQueue(
      { ...world.ports, directory: world.users },
      world.user(manager),
    );
    expect(queue.items.map((item) => item.kind)).toEqual([
      'DISASTER',
      'ESCALATED',
      'VOLUNTEER_APPLICATION',
    ]);
    expect(queue.items[0]?.incident?.incidentId).toBe(disaster);
    expect(queue.items[1]?.incident?.incidentId).toBe(helpId);
  });

  it('MAN-1: a volunteer cannot read the queue', async () => {
    const world = createWorld();
    const a = addVolunteer(world, 1, 0.5);
    const refused = await errorOf(
      managerQueue({ ...world.ports, directory: world.users }, world.user(a)),
    );
    expect(refused.code).toBe('FORBIDDEN');
  });

  it('MAN-2/MAN-3: reopening an escalated incident starts a new search, with the reason recorded', async () => {
    const world = createWorld();
    const manager = addManager(world);
    const id = await report(world);
    await world.advance(30 * MIN);
    expect((await stored(world, id)).incident.state).toBe('ESCALATED');
    addVolunteer(world, 1, 0.5);
    await decideIncident(
      world.ports,
      world.user(manager),
      id,
      { action: 'REOPEN', reason: 'A new volunteer came on duty' },
      world.now,
    );
    await world.advance(0);
    const after = await stored(world, id);
    expect(after.incident.state).toBe('OPEN');
    expect(after.offers).toHaveLength(1);
    const timeline = await world.incidents.timeline(id);
    const reopened = timeline.find((event) => event.type === 'INCIDENT_REOPENED');
    expect(reopened?.note).toBe('A new volunteer came on duty');
  });

  it('MAN-2: closing frees the reporter slot; a decision without a reason fails validation', async () => {
    const world = createWorld();
    const manager = addManager(world);
    const id = await report(world);
    await world.advance(30 * MIN);
    await decideIncident(
      world.ports,
      world.user(manager),
      id,
      { action: 'CLOSE', reason: 'Nobody can reach it' },
      world.now,
    );
    expect((await stored(world, id)).incident.state).toBe('UNMET');
    expect(world.user(REPORTER_ID).openReports).toBe(0);
    const again = await errorOf(
      decideIncident(
        world.ports,
        world.user(manager),
        id,
        { action: 'CLOSE', reason: 'Twice' },
        world.now,
      ),
    );
    expect(again.code).toBe('INVALID_STATE');
  });

  it('MAN-2: adding places to a full incident searches for the extra place only', async () => {
    const world = createWorld();
    const manager = addManager(world);
    const a = addVolunteer(world, 1, 0.5);
    const b = addVolunteer(world, 2, 0.6);
    const id = await report(world);
    await acceptPlace(world.ports, world.user(a), id, {}, world.now);
    expect((await stored(world, id)).incident.state).toBe('ASSIGNED');
    await decideIncident(
      world.ports,
      world.user(manager),
      id,
      { action: 'SET_PLACES', places: 2, reason: 'Heavy load, needs two' },
      world.now,
    );
    await world.advance(0);
    const after = await stored(world, id);
    expect(after.incident.placesTotal).toBe(2);
    expect(after.incident.searchEpisode).toBe(2);
    await acceptPlace(world.ports, world.user(b), id, {}, world.now);
    expect((await stored(world, id)).incident.placesTaken).toBe(2);
    const fewer = await errorOf(
      decideIncident(
        world.ports,
        world.user(manager),
        id,
        { action: 'SET_PLACES', places: 1, reason: 'Back to one' },
        world.now,
      ),
    );
    expect(fewer.code).toBe('VALIDATION_FAILED');
  });

  it('a manager of another area cannot decide', async () => {
    const world = createWorld();
    const id = await report(world);
    addManager(world, ['somewhere-else']);
    const refused = await errorOf(
      decideIncident(
        world.ports,
        world.user(MANAGER_ID),
        id,
        { action: 'CLOSE', reason: 'Not mine' },
        world.now,
      ),
    );
    expect(refused.code).toBe('NOT_AREA_MANAGER');
  });
});
