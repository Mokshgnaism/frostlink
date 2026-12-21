// The stored user profile (Users table, pk USER#<sub>, sk PROFILE). Owner: P1.
// Field list: docs/api/p1-platform-auth.md §4.
import type {
  AreaId,
  Gender,
  GovernmentId,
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
  /** Profile addresses (21 Dec): written by the person, never shown to anyone else. */
  permanentAddress: string | null;
  currentAddress: string | null;
  /** ISO country the person chose on their profile (21 Dec). */
  country: string | null;
  /** Private, only shown to the person (21 Dec). */
  gender: Gender | null;
  /** Set by a manager (21 Dec): only delivery partners are offered deliveries (HELP). */
  deliveryPartner: boolean;
  /** Government ID seen through DigiLocker (21 Dec); never an ID number. */
  identity: {
    method: 'DIGILOCKER';
    documents: GovernmentId[];
    verifiedAt: IsoDateTime;
    name: string | null;
  } | null;
  activeIncidentId: Ulid | null;
  openReports: number;
  confirmedJobs: number;
  /** Coins earned minus coins spent on gifts (21 Dec). */
  coins: number;
  /** Sum and count of the 1–5 ratings reporters gave this person's deliveries (21 Dec). */
  ratingSum: number;
  ratingCount: number;
  /** Delivery fees earned and not yet paid out, in walletCurrency (21 Dec). */
  walletBalance: number;
  walletCurrency: string | null;
  /** Where payouts go, e.g. name@okaxis. Never shown to anyone but managers paying out. */
  upiId: string | null;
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
    permanentAddress: null,
    currentAddress: null,
    country: null,
    gender: null,
    deliveryPartner: false,
    identity: null,
    activeIncidentId: null,
    openReports: 0,
    confirmedJobs: 0,
    coins: 0,
    ratingSum: 0,
    ratingCount: 0,
    walletBalance: 0,
    walletCurrency: null,
    upiId: null,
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
  'coins',
  'ratingSum',
  'ratingCount',
  'walletBalance',
  'walletCurrency',
  'upiId',
  'identity',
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
