// Storage ports for the incident engine (design §5.1, §6.1; docs/plans/incident-engine.md).
// Every change to an incident is ONE IncidentChange, written by IncidentStore.apply() as one
// transaction: META (guarded by state and version), the Event, places, offers and user links.
// This is the `transition()` of CLAUDE.md rule 1: there is no other way to change `state`.
import type {
  ActorRole,
  AreaId,
  EventReason,
  HazardOutcome,
  IncidentEventType,
  IncidentListView,
  IncidentState,
  IsoDateTime,
  JobType,
  LatLng,
  OfferOutcome,
  Page,
  PlaceState,
  ReportCategory,
  ReportType,
  Ulid,
  UserId,
  YesNoUnsure,
} from '@frostlink/shared';

/** The incident META item. Holds no exact location (SAF-3): that is in SecureLocations. */
export interface IncidentRecord {
  incidentId: Ulid;
  areaId: AreaId;
  type: ReportType;
  category: ReportCategory;
  jobType: JobType;
  sensitive: boolean;
  state: IncidentState;
  version: number;
  placesTotal: number;
  placesTaken: number;
  leadId: UserId | null;
  reporterId: UserId;
  roundedLocation: LatLng | null;
  needBy: IsoDateTime | null;
  /** Raised on every new search, so an older search that wakes up stops (design §6.3). */
  searchEpisode: number;
  searchStartedAt: IsoDateTime;
  /** Volunteers who timed out here are never offered it again (requirements, waves). */
  excluded: UserId[];
  /** Volunteers who declined it (21 Dec); they are also in `excluded`. */
  declinedCount?: number;
  unconfirmed: boolean;
  report: {
    quantity: number | null;
    people: number | null;
    description: string | null;
    hurtOrTrapped: YesNoUnsure | null;
    stillHappening: YesNoUnsure | null;
    reporterStaying: boolean | null;
    photoKey: string | null;
  };
  outcome: {
    quantityDelivered: number | null;
    hazardState: HazardOutcome | null;
    note: string | null;
    submittedBy: UserId;
    submittedAt: IsoDateTime;
  } | null;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
  closedAt: IsoDateTime | null;
  /** A manager released the exact location of a sensitive incident (TRU-6, check 4). */
  locationRelease: { by: UserId; at: IsoDateTime } | null;
}

export interface PlaceRecord {
  incidentId: Ulid;
  userId: UserId;
  state: PlaceState;
  /** New on every accept; timers carry it, so a timer from an earlier attempt is a no-op. */
  attemptId: Ulid;
  takenAt: IsoDateTime;
  startedAt: IsoDateTime | null;
  eta: IsoDateTime | null;
  arrivedAt: IsoDateTime | null;
  /** Raised on every check-in, so an older check-in deadline is a no-op. */
  checkInSeq: number;
  checkInAskedAt: IsoDateTime | null;
  endedAt: IsoDateTime | null;
  /** Snapshot for the status page: first name and approving group only (TRU-7). */
  displayName: string;
  approvedByGroup: string | null;
  isTrusted: boolean;
}

export interface OfferRecord {
  incidentId: Ulid;
  userId: UserId;
  episode: number;
  wave: number;
  sentAt: IsoDateTime;
  outcome: OfferOutcome;
  /** Exact metres from the duty base, kept server-side; volunteers see roughDistanceM. */
  distanceM: number | null;
}

/** One Events item: the timeline (STA-1) and the outbox for notifications (NOT-1). */
export interface IncidentEventRecord {
  eventId: Ulid;
  incidentId: Ulid;
  type: IncidentEventType;
  at: IsoDateTime;
  actorId: UserId | null;
  actorRole: ActorRole;
  from: IncidentState | null;
  to: IncidentState | null;
  reason: EventReason;
  /** A manager's written reason (MAN-3). Never shown to the reporter. */
  note: string | null;
  /** Recipients for the notify stack (design §6.10). Empty until notifications are built. */
  notify: { userId: UserId; template: string; params: Record<string, string | number> }[];
}

/** The exact location, in the SecureLocations table (design §5.1, rule 2). */
export interface SecureLocationRecord {
  incidentId: Ulid;
  point: LatLng | null;
  accuracyM: number | null;
  source: 'GPS' | 'PIN' | 'NONE';
  landmark: string;
  meetingPoint: string | null;
  reporterStaying: boolean | null;
}

export interface IncidentAggregate {
  incident: IncidentRecord;
  places: PlaceRecord[];
  offers: OfferRecord[];
}

/**
 * A change to a user's profile made in the same transaction as the incident (design §6.4).
 * - TAKE_PLACE: set activeIncidentId; only if none is set, not suspended, approval live (TRU-1,
 *   TRU-4, MAT-5).
 * - FREE_PLACE: clear activeIncidentId if it is this incident.
 * - OPEN_REPORT: openReports + 1; with `limit`, only while below it (REP-7).
 * - CLOSE_REPORT: openReports - 1; plus `coins` when the report was resolved (21 Dec).
 * - CONFIRM_JOB: confirmedJobs + 1; plus `coins`, and the reporter's 1–5 `rating` (21 Dec).
 * None of these touch the profile's version, so they never conflict with a P1 save.
 */
export type UserLinkChange =
  | { userId: UserId; op: 'TAKE_PLACE'; incidentId: Ulid; now: IsoDateTime }
  | { userId: UserId; op: 'FREE_PLACE'; incidentId: Ulid }
  | { userId: UserId; op: 'OPEN_REPORT'; limit: number | null }
  | { userId: UserId; op: 'CLOSE_REPORT'; coins?: number }
  | { userId: UserId; op: 'CONFIRM_JOB'; coins?: number; rating?: number };

export interface IncidentChange {
  /** The META as read: the write happens only if state and version are still these. */
  expected: { state: IncidentState; version: number };
  /** The full next META; the store sets version = expected.version + 1. */
  next: IncidentRecord;
  places?: PlaceRecord[];
  offers?: OfferRecord[];
  users?: UserLinkChange[];
  event: IncidentEventRecord;
}

export interface NewIncident {
  incident: IncidentRecord;
  location: SecureLocationRecord;
  reporter: UserLinkChange & { op: 'OPEN_REPORT' };
  event: IncidentEventRecord;
}

export interface IncidentListOptions {
  view: IncidentListView;
  userId: UserId;
  areaIds: AreaId[];
  state?: IncidentState;
  type?: ReportType;
  category?: ReportCategory;
  limit: number;
  cursor?: string;
}

export interface IncidentStore {
  /** META, places and offers, with a strongly consistent read. */
  get(incidentId: Ulid): Promise<IncidentAggregate | null>;
  /**
   * Creates the incident, its exact location, the reporter's open-report count and the first
   * Event in one transaction. Throws TOO_MANY_OPEN_REPORTS when the limit is reached (REP-7).
   */
  create(input: NewIncident): Promise<void>;
  /**
   * Writes one change in one transaction. Throws CONFLICT if META changed since it was read
   * (the caller re-reads and retries), ALREADY_ACTIVE if a TAKE_PLACE condition failed.
   */
  apply(change: IncidentChange): Promise<void>;
  list(options: IncidentListOptions): Promise<Page<IncidentAggregate>>;
  timeline(incidentId: Ulid): Promise<IncidentEventRecord[]>;
}

/** A delivery partner's latest live position on an incident (21 Dec), one item per partner. */
export interface LivePositionRecord {
  incidentId: Ulid;
  userId: UserId;
  point: LatLng;
  accuracyM: number | null;
  at: IsoDateTime;
}

/** Live positions (21 Dec): written and read only by the location function. */
export interface LivePositionStore {
  putLivePosition(record: LivePositionRecord): Promise<void>;
  getLivePosition(incidentId: Ulid, userId: UserId): Promise<LivePositionRecord | null>;
}

/** Read-only access to exact locations: wired ONLY into the location function (rule 2). */
export interface SecureLocationReader {
  getLocation(incidentId: Ulid): Promise<SecureLocationRecord | null>;
}

/** Who viewed an exact location and why (TRU-5). Written before the location is returned. */
export interface AccessLogWriter {
  logAccess(entry: {
    incidentId: Ulid;
    viewerId: UserId;
    viewerRole: 'VOLUNTEER' | 'MANAGER' | 'ADMIN';
    reason: string;
    at: IsoDateTime;
  }): Promise<void>;
}
