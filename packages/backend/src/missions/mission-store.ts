// Storage port for Warmth Missions and mission requests (MIS-1…MIS-7, MRQ-1…MRQ-3).
// The domain checks rules first for clear errors; every write here is also conditional, so a
// race between two phones can't overfill a role or count a pledge twice (it throws CONFLICT).
import type {
  AreaId,
  IsoDateTime,
  LatLng,
  MissionRequestState,
  MissionRole,
  MissionState,
  MissionType,
  PersonRef,
  PledgeState,
  Ulid,
  UserId,
} from '@frostlink/shared';

export interface MissionRecord {
  missionId: Ulid;
  areaId: AreaId;
  type: MissionType;
  title: string;
  goal: number;
  startsAt: IsoDateTime;
  placeName: string;
  /** Rounded to about 100 m; absent on missions hosted before 21 Dec. */
  point?: LatLng | null;
  notes: string;
  state: MissionState;
  host: PersonRef;
  pledged: number;
  confirmed: number;
  roles: MissionRole[];
  requestId: Ulid | null;
  createdAt: IsoDateTime;
  finishedAt: IsoDateTime | null;
}

export interface MemberRecord {
  missionId: Ulid;
  person: PersonRef;
  roleId: string;
  joinedAt: IsoDateTime;
}

export interface PledgeRecord {
  missionId: Ulid;
  pledgeId: Ulid;
  person: PersonRef;
  quantity: number;
  note: string;
  state: PledgeState;
  confirmedQuantity: number | null;
  confirmedBy: PersonRef | null;
  createdAt: IsoDateTime;
}

export interface MissionAskRecord {
  requestId: Ulid;
  areaId: AreaId;
  type: MissionType;
  idea: string;
  wantedBy: IsoDateTime | null;
  asker: PersonRef;
  supporters: number;
  state: MissionRequestState;
  missionId: Ulid | null;
  declineReason: string | null;
  decidedBy: PersonRef | null;
  createdAt: IsoDateTime;
}

export interface MissionStore {
  /** Creates the mission; with requestId, also moves that request OPEN → HOSTED in one transaction. */
  createMission(mission: MissionRecord): Promise<void>;
  getMission(missionId: Ulid): Promise<MissionRecord | null>;
  /** Newest first. */
  listMissions(areaId: AreaId): Promise<MissionRecord[]>;
  listMembers(missionId: Ulid): Promise<MemberRecord[]>;
  listPledges(missionId: Ulid): Promise<PledgeRecord[]>;
  /** Takes a place: the role must have one free, the person must hold no role. */
  join(member: MemberRecord, roleIndex: number): Promise<void>;
  /** Gives the place back. */
  leave(missionId: Ulid, userId: UserId, roleIndex: number): Promise<void>;
  addPledge(pledge: PledgeRecord): Promise<void>;
  /** PLEDGED → CONFIRMED and adds `quantity` to the mission's confirmed total. */
  confirmPledge(missionId: Ulid, pledgeId: Ulid, quantity: number, by: PersonRef): Promise<void>;
  finish(missionId: Ulid, at: IsoDateTime): Promise<void>;

  createAsk(ask: MissionAskRecord): Promise<void>;
  getAsk(requestId: Ulid): Promise<MissionAskRecord | null>;
  /** Newest first. */
  listAsks(areaId: AreaId): Promise<MissionAskRecord[]>;
  /** The request IDs among `requestIds` that `userId` already supports. */
  supportedBy(userId: UserId, requestIds: Ulid[]): Promise<Set<Ulid>>;
  /** Adds one "I'd join"; returns false if this person already had. */
  support(requestId: Ulid, userId: UserId): Promise<boolean>;
  decline(requestId: Ulid, reason: string, by: PersonRef): Promise<void>;
}
