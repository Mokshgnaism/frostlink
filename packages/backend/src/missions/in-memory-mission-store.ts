// In-memory MissionStore for unit tests. Enforces the same conditions as the DynamoDB one.
import {
  DomainError,
  type AreaId,
  type PersonRef,
  type Ulid,
  type UserId,
} from '@frostlink/shared';
import type {
  MemberRecord,
  MissionAskRecord,
  MissionRecord,
  MissionStore,
  PledgeRecord,
} from './mission-store.ts';

function conflict(message: string): DomainError {
  return new DomainError('CONFLICT', message);
}

export class InMemoryMissionStore implements MissionStore {
  readonly missions = new Map<Ulid, MissionRecord>();
  readonly members = new Map<string, MemberRecord>();
  readonly pledges = new Map<string, PledgeRecord>();
  readonly asks = new Map<Ulid, MissionAskRecord>();
  readonly supports = new Set<string>();

  createMission(mission: MissionRecord): Promise<void> {
    if (this.missions.has(mission.missionId)) throw conflict('Mission exists');
    if (mission.requestId) {
      const ask = this.asks.get(mission.requestId);
      if (ask?.state !== 'OPEN') throw conflict('Request is not open');
      this.asks.set(ask.requestId, { ...ask, state: 'HOSTED', missionId: mission.missionId });
    }
    this.missions.set(mission.missionId, structuredClone(mission));
    return Promise.resolve();
  }

  getMission(missionId: Ulid): Promise<MissionRecord | null> {
    const mission = this.missions.get(missionId);
    return Promise.resolve(mission ? structuredClone(mission) : null);
  }

  listMissions(areaId: AreaId): Promise<MissionRecord[]> {
    return Promise.resolve(
      [...this.missions.values()]
        .filter((mission) => mission.areaId === areaId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((mission) => structuredClone(mission)),
    );
  }

  listMembers(missionId: Ulid): Promise<MemberRecord[]> {
    return Promise.resolve(
      [...this.members.values()].filter((member) => member.missionId === missionId),
    );
  }

  listPledges(missionId: Ulid): Promise<PledgeRecord[]> {
    return Promise.resolve(
      [...this.pledges.values()]
        .filter((pledge) => pledge.missionId === missionId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    );
  }

  join(member: MemberRecord, roleIndex: number): Promise<void> {
    const mission = this.missions.get(member.missionId);
    const role = mission?.roles[roleIndex];
    const key = `${member.missionId}#${member.person.userId}`;
    if (mission?.state !== 'OPEN' || !role || role.taken >= role.places || this.members.has(key)) {
      throw conflict('Could not take the place');
    }
    role.taken += 1;
    this.members.set(key, { ...member });
    return Promise.resolve();
  }

  leave(missionId: Ulid, userId: UserId, roleIndex: number): Promise<void> {
    const key = `${missionId}#${userId}`;
    const role = this.missions.get(missionId)?.roles[roleIndex];
    if (!this.members.has(key) || !role) throw conflict('Not in a role');
    role.taken -= 1;
    this.members.delete(key);
    return Promise.resolve();
  }

  addPledge(pledge: PledgeRecord): Promise<void> {
    const mission = this.missions.get(pledge.missionId);
    if (mission?.state !== 'OPEN') throw conflict('Mission is not open');
    mission.pledged += pledge.quantity;
    this.pledges.set(`${pledge.missionId}#${pledge.pledgeId}`, { ...pledge });
    return Promise.resolve();
  }

  confirmPledge(missionId: Ulid, pledgeId: Ulid, quantity: number, by: PersonRef): Promise<void> {
    const mission = this.missions.get(missionId);
    const key = `${missionId}#${pledgeId}`;
    const pledge = this.pledges.get(key);
    if (mission?.state !== 'OPEN' || pledge?.state !== 'PLEDGED') {
      throw conflict('Pledge is not waiting');
    }
    mission.confirmed += quantity;
    this.pledges.set(key, {
      ...pledge,
      state: 'CONFIRMED',
      confirmedQuantity: quantity,
      confirmedBy: by,
    });
    return Promise.resolve();
  }

  finish(missionId: Ulid, at: string): Promise<void> {
    const mission = this.missions.get(missionId);
    if (mission?.state !== 'OPEN') throw conflict('Mission is not open');
    mission.state = 'FINISHED';
    mission.finishedAt = at;
    return Promise.resolve();
  }

  createAsk(ask: MissionAskRecord): Promise<void> {
    this.asks.set(ask.requestId, { ...ask });
    return Promise.resolve();
  }

  getAsk(requestId: Ulid): Promise<MissionAskRecord | null> {
    const ask = this.asks.get(requestId);
    return Promise.resolve(ask ? { ...ask } : null);
  }

  listAsks(areaId: AreaId): Promise<MissionAskRecord[]> {
    return Promise.resolve(
      [...this.asks.values()]
        .filter((ask) => ask.areaId === areaId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    );
  }

  supportedBy(userId: UserId, requestIds: Ulid[]): Promise<Set<Ulid>> {
    return Promise.resolve(
      new Set(requestIds.filter((id) => this.supports.has(`${id}#${userId}`))),
    );
  }

  support(requestId: Ulid, userId: UserId): Promise<boolean> {
    const key = `${requestId}#${userId}`;
    const ask = this.asks.get(requestId);
    if (!ask || this.supports.has(key)) return Promise.resolve(false);
    this.supports.add(key);
    ask.supporters += 1;
    return Promise.resolve(true);
  }

  decline(requestId: Ulid, reason: string, by: PersonRef): Promise<void> {
    const ask = this.asks.get(requestId);
    if (ask?.state !== 'OPEN') throw conflict('Request is not open');
    this.asks.set(requestId, { ...ask, state: 'DECLINED', declineReason: reason, decidedBy: by });
    return Promise.resolve();
  }
}
