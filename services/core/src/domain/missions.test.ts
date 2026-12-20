import {
  InMemoryAreaStore,
  InMemoryMissionStore,
  newUserRecord,
  type UserRecord,
} from '@frostlink/backend';
import type { CreateMissionRequest } from '@frostlink/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  askForMission,
  confirmPledge,
  createMission,
  declineMissionAsk,
  finishMission,
  joinMission,
  leaveMission,
  listMissionAsks,
  listMissions,
  pledgeToMission,
  supportMissionAsk,
  type MissionPorts,
} from './missions.ts';

const NOW = new Date('2026-12-20T10:00:00Z');
const LATER = new Date('2026-12-27T12:00:00Z');
const AREA = 'iitism-campus';
const OTHER_AREA = 'dhanbad-station';

const user = (userId: string, overrides: Partial<UserRecord> = {}): UserRecord => ({
  ...newUserRecord(userId, `${userId}@example.com`, NOW),
  ...overrides,
});

const manager = user('00000000-0000-4000-8000-000000000002', {
  role: 'MANAGER',
  displayName: 'Asha',
  managerOf: [AREA],
});
const otherManager = user('00000000-0000-4000-8000-000000000003', {
  role: 'MANAGER',
  displayName: 'Kiran',
  managerOf: [OTHER_AREA],
});
const priya = user('00000000-0000-4000-8000-000000000005', { fullName: 'Priya Sharma' });
const ravi = user('00000000-0000-4000-8000-000000000006', { displayName: 'Ravi' });

const blankets: CreateMissionRequest = {
  areaId: AREA,
  type: 'COLLECT',
  title: '40 blankets before the cold wave',
  goal: 40,
  startsAt: '2026-12-26T11:00:00Z',
  placeName: 'Jasper hostel common room',
  roles: [
    { name: 'Collector', places: 1 },
    { name: 'Driver', places: 2 },
  ],
  notes: '',
};

let store: InMemoryMissionStore;
let ports: MissionPorts;

beforeEach(() => {
  store = new InMemoryMissionStore();
  ports = {
    missions: store,
    areas: new InMemoryAreaStore([
      {
        areaId: AREA,
        name: 'IIT (ISM) campus',
        centre: { lat: 23.81, lng: 86.44 },
        radiusM: 1500,
        managers: {},
      },
      {
        areaId: OTHER_AREA,
        name: 'Dhanbad station',
        centre: { lat: 23.79, lng: 86.43 },
        radiusM: 800,
        managers: {},
      },
    ]),
  };
});

describe('hosting (MIS-1)', () => {
  it('MIS-1: a manager hosts a mission and it appears to people in the area', async () => {
    const mission = await createMission(ports, manager, blankets, NOW);
    expect(mission).toMatchObject({ unit: 'ITEMS', state: 'OPEN', host: { displayName: 'Asha' } });
    expect(mission.roles.map((role) => role.roleId)).toEqual(['r1', 'r2']);
    const list = await listMissions(ports, AREA, NOW);
    expect(list.items).toHaveLength(1);
    expect((await listMissions(ports, OTHER_AREA, NOW)).items).toHaveLength(0);
  });

  it('MIS-1: a member or another area’s manager cannot host here', async () => {
    await expect(createMission(ports, priya, blankets, NOW)).rejects.toMatchObject({
      code: 'NOT_AREA_MANAGER',
    });
    await expect(createMission(ports, otherManager, blankets, NOW)).rejects.toMatchObject({
      code: 'NOT_AREA_MANAGER',
    });
  });

  it('MIS-1: keeps the venue point rounded to about 100 m, and none when not given', async () => {
    const withPoint = await createMission(
      ports,
      manager,
      { ...blankets, point: { lat: 23.814372, lng: 86.441618 } },
      NOW,
    );
    expect(withPoint.point).toEqual({ lat: 23.814, lng: 86.442 });
    const withoutPoint = await createMission(ports, manager, blankets, NOW);
    expect(withoutPoint.point).toBeNull();
  });

  it('refuses a start in the past', async () => {
    await expect(
      createMission(ports, manager, { ...blankets, startsAt: '2026-12-19T10:00:00Z' }, NOW),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', field: 'body.startsAt' });
  });
});

describe('roles (MIS-2)', () => {
  it('MIS-2: a full role refuses new people', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    const joined = await joinMission(ports, priya, missionId, 'r1', NOW);
    expect(joined.myRoleId).toBe('r1');
    expect(joined.roles[0]?.taken).toBe(1);
    await expect(joinMission(ports, ravi, missionId, 'r1', NOW)).rejects.toMatchObject({
      code: 'ROLE_FULL',
    });
  });

  it('MIS-2: one role per person; leaving gives the place back', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    await joinMission(ports, priya, missionId, 'r1', NOW);
    await expect(joinMission(ports, priya, missionId, 'r2', NOW)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    const left = await leaveMission(ports, priya, missionId, NOW);
    expect(left.myRoleId).toBeNull();
    expect(left.roles[0]?.taken).toBe(0);
    await joinMission(ports, ravi, missionId, 'r1', NOW);
  });

  it('MIS-2: roles are fixed once the mission starts', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    await expect(joinMission(ports, priya, missionId, 'r2', LATER)).rejects.toMatchObject({
      code: 'MISSION_STARTED',
    });
  });

  it('shows the first name only, never the full name', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    const joined = await joinMission(ports, priya, missionId, 'r2', NOW);
    expect(joined.members[0]?.person.displayName).toBe('Priya');
  });
});

describe('pledges (MIS-3, MIS-4, MIS-7)', () => {
  it('MIS-3: pledged and confirmed totals are kept apart; only confirmed light windows', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    const pledged = await pledgeToMission(
      ports,
      ravi,
      missionId,
      { quantity: 5, note: 'By Friday' },
      NOW,
    );
    expect(pledged).toMatchObject({ pledged: 5, confirmed: 0 });
    const pledgeId = pledged.pledges[0]?.pledgeId ?? '';
    const confirmed = await confirmPledge(ports, manager, missionId, pledgeId, 4);
    expect(confirmed).toMatchObject({ pledged: 5, confirmed: 4 });
    expect(confirmed.pledges[0]).toMatchObject({ state: 'CONFIRMED', confirmedQuantity: 4 });
  });

  it('MIS-3: only the host or an area manager confirms, and only once', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    const pledged = await pledgeToMission(ports, ravi, missionId, { quantity: 2, note: '' }, NOW);
    const pledgeId = pledged.pledges[0]?.pledgeId ?? '';
    await expect(confirmPledge(ports, ravi, missionId, pledgeId, 2)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await confirmPledge(ports, manager, missionId, pledgeId, 2);
    await expect(confirmPledge(ports, manager, missionId, pledgeId, 2)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect((await store.getMission(missionId))?.confirmed).toBe(2);
  });

  it('MIS-7: finishing turns the page into the result and closes pledges', async () => {
    const { missionId } = await createMission(ports, manager, blankets, NOW);
    const done = await finishMission(ports, manager, missionId, LATER);
    expect(done).toMatchObject({ state: 'FINISHED', finishedAt: LATER.toISOString() });
    await expect(
      pledgeToMission(ports, ravi, missionId, { quantity: 1, note: '' }, LATER),
    ).rejects.toMatchObject({ code: 'MISSION_FINISHED' });
  });
});

describe('mission requests (MRQ)', () => {
  it('MRQ-1: anyone asks, and the asker counts as the first "I’d join"', async () => {
    const ask = await askForMission(
      ports,
      priya,
      { areaId: AREA, type: 'COOK', idea: 'Khichdi night near the station gate? I can cook.' },
      NOW,
    );
    expect(ask).toMatchObject({ state: 'OPEN', supporters: 1, supportedByMe: true });
    expect(ask.asker.displayName).toBe('Priya');
  });

  it('MRQ-2: "I’d join" counts once per person', async () => {
    const ask = await askForMission(
      ports,
      priya,
      { areaId: AREA, type: 'COOK', idea: 'Khichdi night near the station gate? I can cook.' },
      NOW,
    );
    await supportMissionAsk(ports, ravi, ask.requestId);
    const again = await supportMissionAsk(ports, ravi, ask.requestId);
    expect(again.supporters).toBe(2);
    const list = await listMissionAsks(ports, ravi, AREA);
    expect(list.items[0]).toMatchObject({ supporters: 2, supportedByMe: true });
  });

  it('MRQ-3: hosting a request links the mission and closes the request', async () => {
    const ask = await askForMission(
      ports,
      priya,
      { areaId: AREA, type: 'COOK', idea: 'Khichdi night near the station gate? I can cook.' },
      NOW,
    );
    const mission = await createMission(
      ports,
      manager,
      { ...blankets, type: 'COOK', requestId: ask.requestId },
      NOW,
    );
    const after = await listMissionAsks(ports, priya, AREA);
    expect(after.items[0]).toMatchObject({ state: 'HOSTED', missionId: mission.missionId });
    await expect(supportMissionAsk(ports, ravi, ask.requestId)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });

  it('MRQ-3: only an area manager declines, with a reason the asker sees', async () => {
    const ask = await askForMission(
      ports,
      priya,
      { areaId: AREA, type: 'VISIT', idea: 'Visit the old couple behind the post office weekly?' },
      NOW,
    );
    await expect(
      declineMissionAsk(ports, otherManager, ask.requestId, 'Not our area'),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER' });
    const declined = await declineMissionAsk(
      ports,
      manager,
      ask.requestId,
      'The NSS visit team already covers that lane',
    );
    expect(declined).toMatchObject({
      state: 'DECLINED',
      declineReason: 'The NSS visit team already covers that lane',
    });
  });
});
