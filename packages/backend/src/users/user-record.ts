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
  role: Role;
  managerOf: AreaId[];
  managerGroup: string | null;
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
  dutyBase: LatLng | null;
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
    role: 'MEMBER',
    managerOf: [],
    managerGroup: null,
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
    dutyBase: null,
    activeIncidentId: null,
    openReports: 0,
    confirmedJobs: 0,
    createdAt: now.toISOString(),
    version: 1,
  };
}

/** Port: how the middleware and domain code read and create users. */
export interface UserStore {
  /** Strongly consistent read, so a suspension applies on the very next request (TRU-4). */
  get(userId: UserId): Promise<UserRecord | null>;
  /** Creates the profile if it does not exist yet; returns the stored profile either way. */
  createIfMissing(record: UserRecord): Promise<UserRecord>;
}
