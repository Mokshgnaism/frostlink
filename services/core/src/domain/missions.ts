// Warmth Missions (MIS-1, MIS-2, MIS-3, MIS-4, MIS-7) and mission requests (MRQ-1…MRQ-3).
// Plan: docs/plans/social-and-warmth-missions.md §5–6. Handlers stay thin; rules live here.
// Missions hold no coordinates: the place is a public landmark name (SAF-3 stays simple).
import type {
  AreaStore,
  MissionAskRecord,
  MissionRecord,
  MissionStore,
  UserRecord,
} from '@frostlink/backend';
import {
  DomainError,
  MISSION_UNITS,
  newUlid,
  roundLatLng,
  type AreaId,
  type CreateMissionAsk,
  type CreateMissionRequest,
  type MissionAsk,
  type MissionAskList,
  type MissionDetail,
  type MissionList,
  type MissionSummary,
  type PersonRef,
  type PledgeRequest,
  type Ulid,
} from '@frostlink/shared';
import { managesArea } from './areas.ts';

/** A mission's venue is kept to about 100 m: enough for "1.2 km away", no finer. */
const MISSION_POINT_STEP = 0.001;

export interface MissionPorts {
  missions: MissionStore;
  areas: AreaStore;
}

/** Finished missions stay in the feed this long (plan §4). */
export const FINISHED_VISIBLE_DAYS = 14;

/**
 * How a person appears on public mission pages: the name they chose, else their first name.
 * Never the full name or email (TRU-7, plan §4).
 */
export function publicPerson(user: UserRecord): PersonRef {
  const firstName = user.fullName?.trim().split(/\s+/)[0] ?? '';
  return { userId: user.userId, displayName: user.displayName ?? firstName };
}

async function requireArea(ports: MissionPorts, areaId: AreaId, field: string): Promise<void> {
  if (!(await ports.areas.get(areaId))) {
    throw new DomainError('AREA_NOT_FOUND', `No area ${areaId}`, { field });
  }
}

async function requireMission(ports: MissionPorts, missionId: Ulid): Promise<MissionRecord> {
  const mission = await ports.missions.getMission(missionId);
  if (!mission) throw new DomainError('NOT_FOUND', 'No such mission');
  return mission;
}

function requireOpen(mission: MissionRecord): void {
  if (mission.state !== 'OPEN') {
    throw new DomainError('MISSION_FINISHED', 'This mission has finished');
  }
}

function requireNotStarted(mission: MissionRecord, now: Date): void {
  requireOpen(mission);
  if (Date.parse(mission.startsAt) <= now.getTime()) {
    throw new DomainError('MISSION_STARTED', 'Roles are fixed once the mission starts');
  }
}

/** The host, an area manager or the admin may confirm pledges and finish. */
function canManage(user: UserRecord, mission: MissionRecord): boolean {
  return user.userId === mission.host.userId || managesArea(user, mission.areaId);
}

function toSummary(mission: MissionRecord): MissionSummary {
  return {
    missionId: mission.missionId,
    areaId: mission.areaId,
    type: mission.type,
    unit: MISSION_UNITS[mission.type],
    title: mission.title,
    goal: mission.goal,
    startsAt: mission.startsAt,
    placeName: mission.placeName,
    point: mission.point ?? null,
    state: mission.state,
    host: mission.host,
    pledged: mission.pledged,
    confirmed: mission.confirmed,
    roles: mission.roles,
    createdAt: mission.createdAt,
    finishedAt: mission.finishedAt,
  };
}

/** MIS-1: a manager hosts a mission in their own area (or the admin anywhere). */
export async function createMission(
  ports: MissionPorts,
  user: UserRecord,
  request: CreateMissionRequest,
  now: Date,
): Promise<MissionDetail> {
  await requireArea(ports, request.areaId, 'body.areaId');
  if (!managesArea(user, request.areaId)) {
    throw new DomainError('NOT_AREA_MANAGER', 'Only this area’s managers can host here', {
      field: 'body.areaId',
    });
  }
  if (Date.parse(request.startsAt) <= now.getTime()) {
    throw new DomainError('VALIDATION_FAILED', 'Start in the future', { field: 'body.startsAt' });
  }
  if (request.requestId) {
    const ask = await ports.missions.getAsk(request.requestId);
    if (ask?.areaId !== request.areaId) {
      throw new DomainError('NOT_FOUND', 'No such request in this area', {
        field: 'body.requestId',
      });
    }
    if (ask.state !== 'OPEN') throw new DomainError('INVALID_STATE', 'The request is not open');
  }

  const mission: MissionRecord = {
    missionId: newUlid(now),
    areaId: request.areaId,
    type: request.type,
    title: request.title,
    goal: request.goal,
    startsAt: request.startsAt,
    placeName: request.placeName,
    point: request.point ? roundLatLng(request.point, MISSION_POINT_STEP) : null,
    notes: request.notes,
    state: 'OPEN',
    host: publicPerson(user),
    pledged: 0,
    confirmed: 0,
    roles: request.roles.map((role, index) => ({
      roleId: `r${String(index + 1)}`,
      name: role.name,
      places: role.places,
      taken: 0,
    })),
    requestId: request.requestId ?? null,
    createdAt: now.toISOString(),
    finishedAt: null,
  };
  await ports.missions.createMission(mission);
  return getMission(ports, user, mission.missionId);
}

/** Missions in an area: open ones, and finished ones from the last 14 days. */
export async function listMissions(
  ports: MissionPorts,
  areaId: AreaId,
  now: Date,
): Promise<MissionList> {
  await requireArea(ports, areaId, 'query.areaId');
  const cutoff = now.getTime() - FINISHED_VISIBLE_DAYS * 24 * 60 * 60 * 1000;
  const missions = await ports.missions.listMissions(areaId);
  return {
    items: missions
      .filter(
        (mission) => mission.state === 'OPEN' || Date.parse(mission.finishedAt ?? '') >= cutoff,
      )
      .map(toSummary),
  };
}

/** The mission page: roles, members, pledges and totals (MIS-3, MIS-7). */
export async function getMission(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  const [members, pledges] = await Promise.all([
    ports.missions.listMembers(missionId),
    ports.missions.listPledges(missionId),
  ]);
  return {
    ...toSummary(mission),
    notes: mission.notes,
    requestId: mission.requestId,
    members: members.map((member) => ({ person: member.person, roleId: member.roleId })),
    pledges: pledges.map((pledge) => ({
      pledgeId: pledge.pledgeId,
      person: pledge.person,
      quantity: pledge.quantity,
      note: pledge.note,
      state: pledge.state,
      confirmedQuantity: pledge.confirmedQuantity,
      createdAt: pledge.createdAt,
    })),
    myRoleId: members.find((member) => member.person.userId === user.userId)?.roleId ?? null,
    canManage: canManage(user, mission),
  };
}

/** MIS-2: take one place in one role, before the start. A full role refuses. */
export async function joinMission(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
  roleId: string,
  now: Date,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  requireNotStarted(mission, now);
  const roleIndex = mission.roles.findIndex((role) => role.roleId === roleId);
  const role = mission.roles[roleIndex];
  if (!role) throw new DomainError('NOT_FOUND', 'No such role', { field: 'body.roleId' });
  const members = await ports.missions.listMembers(missionId);
  if (members.some((member) => member.person.userId === user.userId)) {
    throw new DomainError('INVALID_STATE', 'Leave your current role first');
  }
  if (role.taken >= role.places) throw new DomainError('ROLE_FULL', 'This role is full');
  await ports.missions.join(
    { missionId, person: publicPerson(user), roleId, joinedAt: now.toISOString() },
    roleIndex,
  );
  return getMission(ports, user, missionId);
}

/** MIS-2: give the place back, before the start. */
export async function leaveMission(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
  now: Date,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  requireNotStarted(mission, now);
  const members = await ports.missions.listMembers(missionId);
  const mine = members.find((member) => member.person.userId === user.userId);
  if (!mine) throw new DomainError('INVALID_STATE', 'You do not hold a role');
  const roleIndex = mission.roles.findIndex((role) => role.roleId === mine.roleId);
  await ports.missions.leave(missionId, user.userId, roleIndex);
  return getMission(ports, user, missionId);
}

/** MIS-3: anyone may pledge something specific while the mission is open. */
export async function pledgeToMission(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
  request: PledgeRequest,
  now: Date,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  requireOpen(mission);
  await ports.missions.addPledge({
    missionId,
    pledgeId: newUlid(now),
    person: publicPerson(user),
    quantity: request.quantity,
    note: request.note,
    state: 'PLEDGED',
    confirmedQuantity: null,
    confirmedBy: null,
    createdAt: now.toISOString(),
  });
  return getMission(ports, user, missionId);
}

/** MIS-3/MIS-4: the host counts what actually arrived; only confirmed items light windows. */
export async function confirmPledge(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
  pledgeId: Ulid,
  quantity: number,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  if (!canManage(user, mission)) {
    throw new DomainError('FORBIDDEN', 'Only the host or an area manager can confirm');
  }
  requireOpen(mission);
  const pledge = (await ports.missions.listPledges(missionId)).find(
    (candidate) => candidate.pledgeId === pledgeId,
  );
  if (!pledge) throw new DomainError('NOT_FOUND', 'No such pledge');
  if (pledge.state !== 'PLEDGED') throw new DomainError('INVALID_STATE', 'Already confirmed');
  await ports.missions.confirmPledge(missionId, pledgeId, quantity, publicPerson(user));
  return getMission(ports, user, missionId);
}

/** MIS-7: the host finishes; the page becomes the result. */
export async function finishMission(
  ports: MissionPorts,
  user: UserRecord,
  missionId: Ulid,
  now: Date,
): Promise<MissionDetail> {
  const mission = await requireMission(ports, missionId);
  if (!canManage(user, mission)) {
    throw new DomainError('FORBIDDEN', 'Only the host or an area manager can finish');
  }
  requireOpen(mission);
  await ports.missions.finish(missionId, now.toISOString());
  return getMission(ports, user, missionId);
}

// ---------------------------------------------------------------- mission requests (MRQ)

function toAsk(ask: MissionAskRecord, supportedByMe: boolean): MissionAsk {
  return {
    requestId: ask.requestId,
    areaId: ask.areaId,
    type: ask.type,
    idea: ask.idea,
    wantedBy: ask.wantedBy,
    asker: ask.asker,
    supporters: ask.supporters,
    supportedByMe,
    state: ask.state,
    missionId: ask.missionId,
    declineReason: ask.declineReason,
    createdAt: ask.createdAt,
  };
}

/** MRQ-1: anyone signed in asks the area's managers for a mission. */
export async function askForMission(
  ports: MissionPorts,
  user: UserRecord,
  request: CreateMissionAsk,
  now: Date,
): Promise<MissionAsk> {
  await requireArea(ports, request.areaId, 'body.areaId');
  const ask: MissionAskRecord = {
    requestId: newUlid(now),
    areaId: request.areaId,
    type: request.type,
    idea: request.idea,
    wantedBy: request.wantedBy ?? null,
    asker: publicPerson(user),
    // Counted by the asker's own "I'd join" below, in the same conditional way as everyone's.
    supporters: 0,
    state: 'OPEN',
    missionId: null,
    declineReason: null,
    decidedBy: null,
    createdAt: now.toISOString(),
  };
  await ports.missions.createAsk(ask);
  // The asker is the first "I'd join".
  await ports.missions.support(ask.requestId, user.userId);
  return toAsk({ ...ask, supporters: 1 }, true);
}

export async function listMissionAsks(
  ports: MissionPorts,
  user: UserRecord,
  areaId: AreaId,
): Promise<MissionAskList> {
  await requireArea(ports, areaId, 'query.areaId');
  const asks = await ports.missions.listAsks(areaId);
  const supported = await ports.missions.supportedBy(
    user.userId,
    asks.map((ask) => ask.requestId),
  );
  return { items: asks.map((ask) => toAsk(ask, supported.has(ask.requestId))) };
}

/** MRQ-2: "I'd join", once per person; saying it twice changes nothing. */
export async function supportMissionAsk(
  ports: MissionPorts,
  user: UserRecord,
  requestId: Ulid,
): Promise<MissionAsk> {
  const ask = await ports.missions.getAsk(requestId);
  if (!ask) throw new DomainError('NOT_FOUND', 'No such request');
  if (ask.state !== 'OPEN') throw new DomainError('INVALID_STATE', 'The request is closed');
  await ports.missions.support(requestId, user.userId);
  const updated = (await ports.missions.getAsk(requestId)) ?? ask;
  return toAsk(updated, true);
}

/** MRQ-3: an area manager declines with a reason the asker sees. */
export async function declineMissionAsk(
  ports: MissionPorts,
  user: UserRecord,
  requestId: Ulid,
  reason: string,
): Promise<MissionAsk> {
  const ask = await ports.missions.getAsk(requestId);
  if (!ask) throw new DomainError('NOT_FOUND', 'No such request');
  if (!managesArea(user, ask.areaId)) {
    throw new DomainError('NOT_AREA_MANAGER', 'Only this area’s managers can decide');
  }
  if (ask.state !== 'OPEN') throw new DomainError('INVALID_STATE', 'The request is closed');
  await ports.missions.decline(requestId, reason, publicPerson(user));
  const updated = (await ports.missions.getAsk(requestId)) ?? ask;
  const supported = await ports.missions.supportedBy(user.userId, [requestId]);
  return toAsk(updated, supported.has(requestId));
}
