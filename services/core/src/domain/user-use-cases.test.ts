import {
  InMemoryAreaStore,
  InMemoryPhotoStore,
  InMemoryUserStore,
  newUserRecord,
  type UserRecord,
} from '@frostlink/backend';
import type {
  ManagerChangeRequest,
  VolunteerApplicationRequest,
  VolunteerDecisionRequest,
} from '@frostlink/shared';
import { DUTY_CELL_PRECISION, dutyCellKey, geohashEncode } from '@frostlink/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  changeManager,
  createPhotoLink,
  decideVolunteer,
  getVolunteer,
  listAreas,
  listManagers,
  listVolunteers,
  submitVolunteerApplication,
  updateMyProfile,
  type UserPorts,
} from './user-use-cases.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const AREA = 'iitism-campus';
const OTHER_AREA = 'dhanbad-station';
const CENTRE = { lat: 23.8143, lng: 86.4412 };

const ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const MANAGER_ID = '00000000-0000-4000-8000-000000000002';
const OTHER_MANAGER_ID = '00000000-0000-4000-8000-000000000003';
const VOLUNTEER_ID = '00000000-0000-4000-8000-000000000004';
const MEMBER_ID = '00000000-0000-4000-8000-000000000005';

const application: VolunteerApplicationRequest = {
  fullName: 'Test Volunteer',
  displayName: 'Ravi',
  photoKey: `profile/${VOLUNTEER_ID}/photo.jpg`,
  organisation: 'Test College',
  areaId: AREA,
  helpOffered: ['BLANKETS', 'FOOD'],
  ageConfirmed18Plus: true,
  safetyRulesAccepted: true,
  safetyRulesVersion: '2026-12-18',
};

const approve: VolunteerDecisionRequest = {
  action: 'APPROVE',
  meetingMode: 'VIDEO_CALL',
  idTypeChecked: 'COLLEGE_ID',
  reference: { name: 'Test Reference', relation: 'Faculty advisor' },
  areaIds: [AREA],
  jobTypes: ['BLANKETS'],
  reason: 'Met on video, college ID checked',
};

let users: InMemoryUserStore;
let areas: InMemoryAreaStore;
let ports: UserPorts;

function addUser(userId: string, overrides: Partial<UserRecord> = {}): UserRecord {
  const user = { ...newUserRecord(userId, `${userId}@example.com`, NOW), ...overrides };
  users.users.set(userId, user);
  return user;
}

async function fresh(userId: string): Promise<UserRecord> {
  const user = await users.get(userId);
  if (!user) throw new Error('missing user');
  return user;
}

async function approvedVolunteer(): Promise<UserRecord> {
  await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
  await decideVolunteer(ports, await fresh(MANAGER_ID), VOLUNTEER_ID, approve, NOW);
  return fresh(VOLUNTEER_ID);
}

beforeEach(() => {
  areas = new InMemoryAreaStore([
    { areaId: AREA, name: 'IIT (ISM) campus', centre: CENTRE, radiusM: 1500, managers: {} },
    {
      areaId: OTHER_AREA,
      name: 'Dhanbad station',
      centre: { lat: 23.79, lng: 86.43 },
      radiusM: 800,
      managers: {},
    },
  ]);
  users = new InMemoryUserStore(areas);
  ports = { users, areas, photos: new InMemoryPhotoStore() };
  addUser(ADMIN_ID, { role: 'ADMIN', displayName: 'Admin', managerGroup: 'FrostLink pilot' });
  addUser(MANAGER_ID, {
    role: 'MANAGER',
    displayName: 'Asha',
    managerOf: [AREA],
    managerGroup: 'NSS unit',
  });
  addUser(OTHER_MANAGER_ID, {
    role: 'MANAGER',
    displayName: 'Kiran',
    managerOf: [OTHER_AREA],
    managerGroup: 'Station group',
  });
  addUser(VOLUNTEER_ID);
  addUser(MEMBER_ID);
});

describe('volunteer applications', () => {
  it('TRU-1: an application makes the user an APPLICANT, not a volunteer', async () => {
    const me = await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    expect(me.volunteer?.status).toBe('APPLICANT');
    expect(me.volunteer?.approval).toBeNull();
  });

  it('refuses a second application with ALREADY_APPLIED', async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    await expect(
      submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW),
    ).rejects.toMatchObject({ code: 'ALREADY_APPLIED', details: { current: 'APPLICANT' } });
  });

  it('refuses a photo that another user uploaded', async () => {
    await expect(
      submitVolunteerApplication(
        ports,
        await fresh(VOLUNTEER_ID),
        { ...application, photoKey: `profile/${MEMBER_ID}/photo.jpg` },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', field: 'body.photoKey' });
  });

  it('gives an upload link under the caller, which their application accepts', async () => {
    const link = await createPhotoLink(ports, await fresh(VOLUNTEER_ID), { kind: 'PROFILE' }, NOW);
    expect(link.key.startsWith(`profile/${VOLUNTEER_ID}/`)).toBe(true);
    expect(link.maxBytes).toBe(2 * 1024 * 1024);
    const me = await submitVolunteerApplication(
      ports,
      await fresh(VOLUNTEER_ID),
      { ...application, photoKey: link.key },
      NOW,
    );
    expect(me.volunteer?.status).toBe('APPLICANT');
  });

  it('refuses an unknown area with AREA_NOT_FOUND', async () => {
    await expect(
      submitVolunteerApplication(
        ports,
        await fresh(VOLUNTEER_ID),
        { ...application, areaId: 'nowhere' },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'AREA_NOT_FOUND', field: 'body.areaId' });
  });
});

describe('manager decisions', () => {
  beforeEach(async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
  });

  it('TRU-3: APPROVE stores who approved, how, the ID type and the reference', async () => {
    const detail = await decideVolunteer(
      ports,
      await fresh(MANAGER_ID),
      VOLUNTEER_ID,
      approve,
      NOW,
    );
    expect(detail.status).toBe('APPROVED');
    expect(detail.approvals[0]).toMatchObject({
      approvedBy: { userId: MANAGER_ID, displayName: 'Asha' },
      meetingMode: 'VIDEO_CALL',
      idTypeChecked: 'COLLEGE_ID',
      reference: { name: 'Test Reference', relation: 'Faculty advisor' },
      expiresAt: '2027-03-19T10:00:00.000Z',
    });
    expect(detail.decisions[0]).toMatchObject({ action: 'APPROVE', reason: approve.reason });
    expect(detail.application).not.toHaveProperty('photoKey');
    // TRU-7: the manager sees the face through a short-lived link, never the raw key.
    expect(detail.photoUrl).toBe(`https://photos.test/view/profile/${VOLUNTEER_ID}/photo.jpg`);
  });

  it('TRU-2: a manager cannot decide about themselves', async () => {
    await expect(
      decideVolunteer(ports, await fresh(MANAGER_ID), MANAGER_ID, approve, NOW),
    ).rejects.toMatchObject({ code: 'CANNOT_DECIDE_OWN_APPLICATION' });
  });

  it('TRU-2: a manager of another area gets NOT_AREA_MANAGER', async () => {
    await expect(
      decideVolunteer(ports, await fresh(OTHER_MANAGER_ID), VOLUNTEER_ID, approve, NOW),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER' });
  });

  it('TRU-2: a manager cannot approve for an area they do not manage', async () => {
    await expect(
      decideVolunteer(
        ports,
        await fresh(MANAGER_ID),
        VOLUNTEER_ID,
        { ...approve, areaIds: [AREA, OTHER_AREA] },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER', field: 'body.areaIds' });
  });

  it('MAKE_TRUSTED needs an approved volunteer', async () => {
    const manager = await fresh(MANAGER_ID);
    const trusted = { action: 'MAKE_TRUSTED', reason: 'Three good jobs' } as const;
    await expect(decideVolunteer(ports, manager, VOLUNTEER_ID, trusted, NOW)).rejects.toMatchObject(
      { code: 'INVALID_STATE', details: { current: 'APPLICANT' } },
    );
    await decideVolunteer(ports, manager, VOLUNTEER_ID, approve, NOW);
    const detail = await decideVolunteer(ports, manager, VOLUNTEER_ID, trusted, NOW);
    expect(detail.status).toBe('TRUSTED');
  });

  it('REJECT returns an applicant to NOT_APPLIED, and they may apply again', async () => {
    await decideVolunteer(
      ports,
      await fresh(MANAGER_ID),
      VOLUNTEER_ID,
      { action: 'REJECT', reason: 'Reference did not answer' },
      NOW,
    );
    expect((await fresh(VOLUNTEER_ID)).volunteerStatus).toBe('NOT_APPLIED');
    const me = await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    expect(me.volunteer?.status).toBe('APPLICANT');
  });

  it('TRU-4: SUSPEND takes the volunteer off duty at once and blocks volunteer actions', async () => {
    const manager = await fresh(MANAGER_ID);
    await decideVolunteer(ports, manager, VOLUNTEER_ID, approve, NOW);
    await updateMyProfile(
      ports,
      await fresh(VOLUNTEER_ID),
      { duty: { onDuty: true, base: CENTRE } },
      NOW,
    );
    await decideVolunteer(
      ports,
      manager,
      VOLUNTEER_ID,
      { action: 'SUSPEND', reason: 'Complaint from reporter' },
      NOW,
    );
    const suspended = await fresh(VOLUNTEER_ID);
    expect(suspended).toMatchObject({ suspended: true, dutyArea: null, onDutyUntil: null });
    await expect(
      updateMyProfile(ports, suspended, { duty: { onDuty: true, base: CENTRE } }, NOW),
    ).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
  });

  it('a suspended volunteer can be approved again', async () => {
    const manager = await fresh(MANAGER_ID);
    await decideVolunteer(ports, manager, VOLUNTEER_ID, approve, NOW);
    await decideVolunteer(
      ports,
      manager,
      VOLUNTEER_ID,
      { action: 'SUSPEND', reason: 'Check' },
      NOW,
    );
    const detail = await decideVolunteer(ports, manager, VOLUNTEER_ID, approve, NOW);
    expect(detail).toMatchObject({ status: 'APPROVED', suspended: false });
    expect(detail.decisions).toHaveLength(3);
  });

  it('a decision on a stale copy of the volunteer fails with CONFLICT', async () => {
    const stale = await fresh(VOLUNTEER_ID);
    await decideVolunteer(ports, await fresh(MANAGER_ID), VOLUNTEER_ID, approve, NOW);
    await expect(
      users.save({ previous: stale, next: { ...stale, displayName: 'x' } }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('PUT /me', () => {
  it('anyone may change their display name', async () => {
    const me = await updateMyProfile(ports, await fresh(MEMBER_ID), { displayName: 'Meera' }, NOW);
    expect(me.displayName).toBe('Meera');
  });

  it('TRU-1: an applicant cannot go on duty', async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    await expect(
      updateMyProfile(
        ports,
        await fresh(VOLUNTEER_ID),
        { duty: { onDuty: true, base: CENTRE } },
        NOW,
      ),
    ).rejects.toMatchObject({ code: 'NOT_A_VOLUNTEER' });
  });

  it('VOL-1: offersNow outside the approved job types is refused', async () => {
    const volunteer = await approvedVolunteer();
    await expect(
      updateMyProfile(ports, volunteer, { preferences: { offersNow: ['TRANSPORT'] } }, NOW),
    ).rejects.toMatchObject({
      code: 'JOB_TYPE_NOT_APPROVED',
      details: { notApproved: ['TRANSPORT'] },
    });
  });

  it('VOL-2 (21 Dec): duty stays on until switched off, keyed by the base cell, ~100 m base', async () => {
    const volunteer = await approvedVolunteer();
    const me = await updateMyProfile(
      ports,
      volunteer,
      { duty: { onDuty: true, base: { lat: 23.81437, lng: 86.44162 } } },
      NOW,
    );
    expect(me.volunteer?.duty).toEqual({
      onDuty: true,
      until: volunteer.approvalExpiresAt, // on until switched off, at most until approval ends
      base: { lat: 23.814, lng: 86.442 },
    });
    expect((await fresh(VOLUNTEER_ID)).dutyArea).toBe(
      dutyCellKey(geohashEncode({ lat: 23.814, lng: 86.442 }, DUTY_CELL_PRECISION)),
    );
  });

  it('VOL-2: going off duty deletes the base and the area (SAF-8)', async () => {
    const volunteer = await approvedVolunteer();
    await updateMyProfile(ports, volunteer, { duty: { onDuty: true, base: CENTRE } }, NOW);
    await updateMyProfile(ports, await fresh(VOLUNTEER_ID), { duty: { onDuty: false } }, NOW);
    expect(await fresh(VOLUNTEER_ID)).toMatchObject({
      onDutyUntil: null,
      dutyArea: null,
      dutyBase: null,
    });
  });

  it('21 Dec: a volunteer can go on duty anywhere, not only inside a pilot area', async () => {
    const volunteer = await approvedVolunteer();
    const me = await updateMyProfile(
      ports,
      volunteer,
      { duty: { onDuty: true, base: { lat: 28.61, lng: 77.2 } } },
      NOW,
    );
    expect(me.volunteer?.duty.onDuty).toBe(true);
  });

  it('TRU-9: a volunteer whose approval expired cannot go on duty', async () => {
    const volunteer = await approvedVolunteer();
    const later = new Date('2027-04-01T00:00:00Z');
    await expect(
      updateMyProfile(ports, volunteer, { duty: { onDuty: true, base: CENTRE } }, later),
    ).rejects.toMatchObject({ code: 'APPROVAL_EXPIRED' });
  });
});

describe('delivery partners (21 Dec)', () => {
  it('a manager makes an approved volunteer a delivery partner, and can remove it', async () => {
    await approvedVolunteer();
    const reason = 'Has a scooter';
    await expect(
      decideVolunteer(
        ports,
        await fresh(MANAGER_ID),
        ADMIN_ID,
        { action: 'MAKE_DELIVERY_PARTNER', reason },
        NOW,
      ),
    ).rejects.toBeDefined(); // not a volunteer
    await decideVolunteer(
      ports,
      await fresh(MANAGER_ID),
      VOLUNTEER_ID,
      { action: 'MAKE_DELIVERY_PARTNER', reason },
      NOW,
    );
    expect((await fresh(VOLUNTEER_ID)).deliveryPartner).toBe(true);
    await decideVolunteer(
      ports,
      await fresh(MANAGER_ID),
      VOLUNTEER_ID,
      { action: 'REMOVE_DELIVERY_PARTNER', reason },
      NOW,
    );
    expect((await fresh(VOLUNTEER_ID)).deliveryPartner).toBe(false);
  });
});

describe('manager lists', () => {
  it('lists applicants of the manager’s only area, oldest first', async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    const list = await listVolunteers(ports, await fresh(MANAGER_ID), { limit: 20 }, NOW);
    expect(list.items.map((item) => item.userId)).toEqual([VOLUNTEER_ID]);
    expect(list.nextCursor).toBeNull();
  });

  it('filters by status', async () => {
    await approvedVolunteer();
    const manager = await fresh(MANAGER_ID);
    expect(
      (await listVolunteers(ports, manager, { limit: 20, status: 'APPLICANT' }, NOW)).items,
    ).toHaveLength(0);
    expect(
      (await listVolunteers(ports, manager, { limit: 20, status: 'APPROVED' }, NOW)).items,
    ).toHaveLength(1);
  });

  it("refuses another area's list with NOT_AREA_MANAGER", async () => {
    await expect(
      listVolunteers(ports, await fresh(MANAGER_ID), { limit: 20, areaId: OTHER_AREA }, NOW),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER' });
  });

  it('the admin must choose an area', async () => {
    await expect(
      listVolunteers(ports, await fresh(ADMIN_ID), { limit: 20 }, NOW),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED', field: 'query.areaId' });
  });

  it("a manager of another area cannot open a volunteer's details", async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    await expect(
      getVolunteer(ports, await fresh(OTHER_MANAGER_ID), VOLUNTEER_ID, NOW),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER' });
  });
});

describe('admin: managers and areas', () => {
  const appoint: ManagerChangeRequest & { action: 'APPOINT' } = {
    action: 'APPOINT',
    email: `${MEMBER_ID}@example.com`,
    group: 'NSS unit',
    areaIds: [AREA],
    reason: 'Second campus manager',
  };

  it('MAN-4: appointing makes the person a manager of the area', async () => {
    const result = await changeManager(ports, await fresh(ADMIN_ID), appoint, NOW);
    expect(result.manager).toMatchObject({ userId: MEMBER_ID, areaIds: [AREA], group: 'NSS unit' });
    expect((await areas.get(AREA))?.managers).toEqual({ [MEMBER_ID]: 'NSS unit' });
    expect((await listManagers(ports)).items.map((m) => m.userId)).toEqual([MEMBER_ID]);
    // The admin asking is listed first, for every area, marked as the admin (21 Dec).
    const asAdmin = await listManagers(ports, await fresh(ADMIN_ID));
    expect(asAdmin.items[0]).toMatchObject({ userId: ADMIN_ID, isAdmin: true });
    expect(asAdmin.items[0]?.areaIds).toContain(AREA);
    expect(asAdmin.items.map((m) => m.userId)).toEqual([ADMIN_ID, MEMBER_ID]);
  });

  it('warns when an area has fewer than two managers', async () => {
    const result = await changeManager(ports, await fresh(ADMIN_ID), appoint, NOW);
    expect(result.shortAreas).toEqual([AREA]);
  });

  it('MAN-4: a removed manager is refused on their next manager request', async () => {
    const admin = await fresh(ADMIN_ID);
    await changeManager(ports, admin, appoint, NOW);
    await changeManager(
      ports,
      admin,
      { action: 'REMOVE', userId: MEMBER_ID, reason: 'Left the group' },
      NOW,
    );
    const removed = await fresh(MEMBER_ID);
    expect(removed.role).toBe('MEMBER');
    expect((await areas.get(AREA))?.managers).toEqual({});
    await expect(
      listVolunteers(ports, removed, { limit: 20, areaId: AREA }, NOW),
    ).rejects.toMatchObject({ code: 'NOT_AREA_MANAGER' });
  });

  it('refuses someone who has never signed in, and duplicate appointments', async () => {
    const admin = await fresh(ADMIN_ID);
    await expect(
      changeManager(ports, admin, { ...appoint, email: 'nobody@example.com' }, NOW),
    ).rejects.toMatchObject({ code: 'USER_NOT_FOUND' });
    await changeManager(ports, admin, appoint, NOW);
    await expect(changeManager(ports, admin, appoint, NOW)).rejects.toMatchObject({
      code: 'ALREADY_MANAGER',
    });
  });

  it('lists areas with manager groups but no manager names', async () => {
    await changeManager(ports, await fresh(ADMIN_ID), appoint, NOW);
    const list = await listAreas(ports);
    expect(list.items[0]).toEqual({
      areaId: OTHER_AREA,
      name: 'Dhanbad station',
      centre: { lat: 23.79, lng: 86.43 },
      radiusM: 800,
      managerGroups: [],
    });
    expect(list.items[1]?.managerGroups).toEqual(['NSS unit']);
  });
});

describe('alerts near home', () => {
  it('HOM-1: any user may save a home, stored rounded to ~100 m, and delete it', async () => {
    const saved = await updateMyProfile(
      ports,
      await fresh(MEMBER_ID),
      { home: { lat: 23.81437, lng: 86.44162 } },
      NOW,
    );
    expect(saved.home).toEqual({ lat: 23.814, lng: 86.442 });
    const deleted = await updateMyProfile(ports, await fresh(MEMBER_ID), { home: null }, NOW);
    expect(deleted.home).toBeNull();
    expect(await users.residentsNear(CENTRE, 1000)).toEqual([]);
  });

  it('HOM-2: finds residents within 1 km, nearest first, and not one 1.5 km away', async () => {
    await updateMyProfile(
      ports,
      await fresh(MEMBER_ID),
      { home: { lat: 23.8215, lng: 86.4412 } },
      NOW,
    ); // ~800 m
    await updateMyProfile(
      ports,
      await fresh(VOLUNTEER_ID),
      { home: { lat: 23.815, lng: 86.4412 } },
      NOW,
    ); // ~80 m
    await updateMyProfile(
      ports,
      await fresh(ADMIN_ID),
      { home: { lat: 23.8278, lng: 86.4412 } },
      NOW,
    ); // ~1.5 km
    expect(await users.residentsNear(CENTRE, 1000)).toEqual([VOLUNTEER_ID, MEMBER_ID]);
  });

  it("HOM-5: a manager's view of a volunteer never includes their home", async () => {
    await submitVolunteerApplication(ports, await fresh(VOLUNTEER_ID), application, NOW);
    await updateMyProfile(ports, await fresh(VOLUNTEER_ID), { home: CENTRE }, NOW);
    const detail = await getVolunteer(ports, await fresh(MANAGER_ID), VOLUNTEER_ID, NOW);
    expect(JSON.stringify(detail)).not.toContain('home');
    expect(JSON.stringify(detail)).not.toContain(String(CENTRE.lat));
  });
});
