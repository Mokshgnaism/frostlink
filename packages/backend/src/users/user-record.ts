// The stored user profile (Users table, pk USER#<sub>, sk PROFILE). Owner: P1.
// Field list: docs/api/p1-platform-auth.md §4.
import type {
  AreaId,
  IsoDateTime,
  JobType,
  LatLng,
  PersonRef,
  Role,
  Ulid,
  UserId,
  VolunteerStatus,
} from '@frostlink/shared';

export interface UserRecord {
  userId: UserId;
  email: string;
  displayName: string | null;
  fullName: string | null;
  photoKey: string | null;
  organisation: string | null;
  helpOffered: JobType[];
  role: Role;
  managerOf: AreaId[];
  managerGroup: string | null;
  managerAppointedBy: PersonRef | null;
  managerAppointedAt: IsoDateTime | null;
  volunteerStatus: VolunteerStatus;
  suspended: boolean;
  applicationAreaId: AreaId | null;
  applicationSubmittedAt: IsoDateTime | null;
  approvalAreaIds: AreaId[];
  approvalJobTypes: JobType[];
  approvedBy: (PersonRef & { group: string }) | null;
  approvedAt: IsoDateTime | null;
  approvalExpiresAt: IsoDateTime | null;
  travelKm: number;
  offersNow: JobType[];
  onDutyUntil: IsoDateTime | null;
  /** The approved area that contains dutyBase; the byAreaDuty GSI key (VOL-2). */
  dutyArea: AreaId | null;
  dutyBase: LatLng | null;
  /** Opt-in home for alerts near home, rounded to ~100 m (HOM-1). Never shown to others (HOM-5). */
  home: LatLng | null;
  activeIncidentId: Ulid | null;
  openReports: number;
  confirmedJobs: number;
  createdAt: IsoDateTime;
  version: number;
}

export const DEFAULT_TRAVEL_KM = 5;

/** A brand-new profile for someone who has just signed in for the first time. */
export function newUserRecord(userId: UserId, email: string, now: Date): UserRecord {
  return {
    userId,
    email: email.toLowerCase(),
    displayName: null,
    fullName: null,
    photoKey: null,
    organisation: null,
    helpOffered: [],
    role: 'MEMBER',
    managerOf: [],
    managerGroup: null,
    managerAppointedBy: null,
    managerAppointedAt: null,
    volunteerStatus: 'NOT_APPLIED',
    suspended: false,
    applicationAreaId: null,
    applicationSubmittedAt: null,
    approvalAreaIds: [],
    approvalJobTypes: [],
    approvedBy: null,
    approvedAt: null,
    approvalExpiresAt: null,
    travelKm: DEFAULT_TRAVEL_KM,
    offersNow: [],
    onDutyUntil: null,
    dutyArea: null,
    dutyBase: null,
    home: null,
    activeIncidentId: null,
    openReports: 0,
    confirmedJobs: 0,
    createdAt: now.toISOString(),
    version: 1,
  };
}

/**
 * Fields other sections write in their own transactions (p1 doc §4). P1 code never writes them,
 * so a P1 save cannot overwrite a concurrent accept, report or confirmation.
 */
export const FIELDS_WRITTEN_ELSEWHERE = [
  'activeIncidentId',
  'openReports',
  'confirmedJobs',
] as const;

/** A history item stored next to the profile: `APPLICATION`, `APPROVAL#<iso>`, `DECISION#<iso>`, `ROLE#<iso>`. */
export interface UserHistoryItem {
  sk: string;
  data: Record<string, unknown>;
}

/** Who manages an area, changed in the same transaction as the manager's profile (MAN-4). */
export interface AreaManagerChange {
  areaId: AreaId;
  /** Add this user with their group, or remove them (group null). */
  userId: UserId;
  group: string | null;
}

/** One atomic change to a user: the new profile, plus items written with it. */
export interface UserChange {
  previous: UserRecord;
  next: UserRecord;
  history?: UserHistoryItem[];
  areaManagers?: AreaManagerChange[];
}

/** Port: how the middleware and domain code read and write users. */
export interface UserStore {
  /** Strongly consistent read, so a suspension applies on the very next request (TRU-4). */
  get(userId: UserId): Promise<UserRecord | null>;
  /** Creates the profile if it does not exist yet; returns the stored profile either way. */
  createIfMissing(record: UserRecord): Promise<UserRecord>;
  /**
   * Writes the change in one transaction, only if nobody saved the user since `previous` was read
   * (otherwise throws DomainError CONFLICT). Returns the saved profile, with the version raised.
   */
  save(change: UserChange): Promise<UserRecord>;
}
