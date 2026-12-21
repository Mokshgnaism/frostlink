// The incident contract: states, the transition table, places, offers, events, timers, and the
// API shapes of /incidents/* (requirements "Incident lifecycle"; design §5.1, §6.1–§6.6).
// Used by the server to allow transitions and by the web app to decide which buttons to show.
// Written by P3 for the whole team (docs/plans/incident-engine.md); P2 owns packages/shared.
import { z } from 'zod';
import type { Funding, ProofView } from './rewards.ts';
import {
  LatLngSchema,
  PageQuerySchema,
  UlidSchema,
  type AreaId,
  type IsoDateTime,
  type LatLng,
} from './common.ts';
import type { JobType } from './users.ts';
import {
  REPORT_CATEGORIES,
  REPORT_TYPES,
  type ReportCategory,
  type ReportType,
} from './reports.ts';

// ------------------------------------------------------------------ states and transitions

export const INCIDENT_STATES = [
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
  'ESCALATED',
  'RESOLVED',
  'UNMET',
  'CANCELLED',
] as const;
export type IncidentState = (typeof INCIDENT_STATES)[number];

/** RESOLVED, UNMET and CANCELLED are final (requirements, "Incident lifecycle"). */
export const FINAL_STATES: readonly IncidentState[] = ['RESOLVED', 'UNMET', 'CANCELLED'];

/** States in which somebody can still take a place. */
export const SEARCHING_STATES: readonly IncidentState[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS'];

/**
 * Every allowed transition, from the requirements' lifecycle table. ASSIGNED and IN_PROGRESS may
 * also stay where they are when one of several places changes (handled by the domain).
 */
export const INCIDENT_TRANSITIONS: Readonly<Record<IncidentState, readonly IncidentState[]>> = {
  OPEN: ['ASSIGNED', 'ESCALATED', 'CANCELLED'],
  ASSIGNED: ['IN_PROGRESS', 'OPEN', 'ESCALATED', 'CANCELLED'],
  IN_PROGRESS: ['AWAITING_CONFIRMATION', 'ASSIGNED', 'OPEN', 'ESCALATED'],
  AWAITING_CONFIRMATION: ['RESOLVED', 'ESCALATED'],
  ESCALATED: ['OPEN', 'ASSIGNED', 'UNMET'],
  RESOLVED: [],
  UNMET: [],
  CANCELLED: [],
};

export function canTransition(from: IncidentState, to: IncidentState): boolean {
  return from === to || INCIDENT_TRANSITIONS[from].includes(to);
}

export function isFinalState(state: IncidentState): boolean {
  return FINAL_STATES.includes(state);
}

// ------------------------------------------------------------------ places and offers

/** A volunteer's place on an incident (semaphore slot, design §6.4). */
export const PLACE_STATES = [
  'ASSIGNED',
  'IN_PROGRESS',
  'FINISHED',
  'RELEASED',
  'TIMED_OUT',
  'REMOVED',
] as const;
export type PlaceState = (typeof PLACE_STATES)[number];

/** Places that count against placesTotal. */
export const HELD_PLACE_STATES: readonly PlaceState[] = ['ASSIGNED', 'IN_PROGRESS'];

// DECLINED (21 Dec): the volunteer said no; the next nearest volunteer is asked at once.
export const OFFER_OUTCOMES = ['PENDING', 'ACCEPTED', 'DECLINED'] as const;
export type OfferOutcome = (typeof OFFER_OUTCOMES)[number];

// ------------------------------------------------------------------ events (STA-1)

export const INCIDENT_EVENT_TYPES = [
  'INCIDENT_CREATED',
  'OFFERS_SENT',
  'SEARCH_FOUND_NOBODY',
  'PLACE_ACCEPTED',
  'PLACE_STARTED',
  'CHECK_IN_ASKED',
  'CHECKED_IN',
  'ARRIVED',
  'PLACE_RELEASED',
  'PLACE_TIMED_OUT',
  'OUTCOME_SUBMITTED',
  'INCIDENT_CONFIRMED',
  'NOT_RECEIVED',
  'RESOLVED_UNCONFIRMED',
  'INCIDENT_ESCALATED',
  'INCIDENT_CANCELLED',
  'INCIDENT_REOPENED',
  'INCIDENT_CLOSED_UNMET',
  'PLACES_CHANGED',
  'LOCATION_RELEASED',
  'OFFER_DECLINED',
] as const;
export type IncidentEventType = (typeof INCIDENT_EVENT_TYPES)[number];

/** Why something happened, as a code the web app turns into plain words (STA-1, QUA-4). */
export const EVENT_REASONS = [
  'REPORTED',
  'OUTSIDE_AREAS',
  'WAVE',
  'VOLUNTEER_ACTION',
  'NOT_STARTED_IN_TIME',
  'NO_CHECK_IN_REPLY',
  'NOBODY_ACCEPTED',
  'NEED_BY_PASSED',
  'REPORTER_CONFIRMED',
  'MANAGER_CONFIRMED',
  'NOT_RECEIVED',
  'NO_ANSWER_IN_12H',
  'REPORTER_CANCELLED',
  'MANAGER_DECISION',
] as const;
export type EventReason = (typeof EVENT_REASONS)[number];

export type ActorRole = 'REPORTER' | 'VOLUNTEER' | 'MANAGER' | 'SYSTEM';

// ------------------------------------------------------------------ constants (all through TIME_SCALE)

/**
 * Search waves (changed 21 Dec at the humans' request: FrostLink works anywhere, and a report
 * reaches volunteers within 30 km of where it was made): 10 km at once, 20 km after 10 min,
 * 30 km after 20 min, nearest first (MAT-2, design §6.3).
 */
export const SEARCH_WAVES_KM = [10, 20, 30] as const;
/** The furthest a volunteer is asked to travel to a report. */
export const MATCH_RADIUS_KM = 30;
export const WAVE_INTERVAL_MINUTES = 10;
export const OFFERS_PER_WAVE = 5;
/** OPEN for 30 minutes with no acceptance → ESCALATED (only if nobody holds a place). */
export const ESCALATE_AFTER_MINUTES = 30;
/** ASSIGNED for 15 minutes without Start → the place is given back (DEL-2). */
export const START_DEADLINE_MINUTES = 15;
/** After the arrival time, 10 minutes to answer the check-in (DEL-2). */
export const CHECK_IN_REPLY_MINUTES = 10;
/** AWAITING_CONFIRMATION for 12 hours → RESOLVED, unconfirmed. */
export const CONFIRM_TIMEOUT_MINUTES = 12 * 60;
export const ETA_MINUTES_MAX = 240;
export const PLACES_MIN = 1;
export const PLACES_MAX = 10;
/** REP-7: open reports per account (disasters are exempt). */
export const MAX_OPEN_REPORTS = 3;
/** SAF-3: public positions snap to a 0.005° grid (≈ 550 m), never jitter (design §5.3). */
export const ROUNDED_LOCATION_STEP = 0.005;
/** Distances shown to volunteers are rounded to this many metres (NOT-7). */
export const ROUGH_DISTANCE_STEP_M = 500;

/**
 * A duration in milliseconds after TIME_SCALE (rule 6). Demo mode uses TIME_SCALE = 60, so
 * 15 minutes become 15 seconds. Every timer in the engine goes through this one function.
 */
export function scaledMs(minutes: number, timeScale: number): number {
  const scale = Number.isFinite(timeScale) && timeScale > 0 ? timeScale : 1;
  return Math.round((minutes * 60_000) / scale);
}

/** Rounds a distance for display to volunteers (never an exact distance, NOT-7). */
export function roughDistanceM(metres: number): number {
  return Math.max(
    ROUGH_DISTANCE_STEP_M,
    Math.round(metres / ROUGH_DISTANCE_STEP_M) * ROUGH_DISTANCE_STEP_M,
  );
}

/** The job type a category needs; road blocks and disasters need a hazard check. */
export function jobTypeFor(type: ReportType, category: ReportCategory): JobType {
  if (type !== 'HELP') return 'HAZARD_CHECK';
  return category as JobType;
}

/** Default places: 2 for transport to a shelter and for sensitive incidents, otherwise 1. */
export function defaultPlaces(
  type: ReportType,
  category: ReportCategory,
  sensitive: boolean,
): number {
  if (type === 'HELP' && (category === 'TRANSPORT' || sensitive)) return 2;
  return 1;
}

// ------------------------------------------------------------------ timers (design §6.3–§6.6)

export const TIMER_KINDS = [
  'SEARCH_WAVE',
  'ESCALATE_IF_UNFILLED',
  'START_DEADLINE',
  'CHECK_IN_DUE',
  'CHECK_IN_EXPIRE',
  'NEED_BY',
  'CONFIRM_TIMEOUT',
  /** A delivery video nobody checked within 30 minutes is approved (21 Dec; rewards.ts). */
  'PROOF_AUTO_APPROVE',
] as const;
export type TimerKind = (typeof TIMER_KINDS)[number];

/** What a timer carries. The handler re-reads the incident; stale fields make it a no-op. */
export const TimerTaskSchema = z
  .object({
    kind: z.enum(TIMER_KINDS),
    incidentId: UlidSchema,
    episode: z.number().int().min(1).optional(),
    wave: z.number().int().min(1).max(SEARCH_WAVES_KM.length).optional(),
    userId: z.string().min(1).max(64).optional(),
    attemptId: UlidSchema.optional(),
    checkInSeq: z.number().int().min(0).optional(),
  })
  .strict();
export type TimerTask = z.infer<typeof TimerTaskSchema>;

// ------------------------------------------------------------------ requests

export const IncidentParamsSchema = z.object({ incidentId: UlidSchema }).strict();
export type IncidentParams = z.infer<typeof IncidentParamsSchema>;

/** POST /incidents/{id}/accept. Hazards need safetyConfirmed: true (SAF-2). */
export const AcceptRequestSchema = z.object({ safetyConfirmed: z.boolean().optional() }).strict();
export type AcceptRequest = z.infer<typeof AcceptRequestSchema>;

/** POST /incidents/{id}/start: the volunteer gives an arrival time (DEL-1). */
export const StartRequestSchema = z
  .object({ etaMinutes: z.number().int().min(1).max(ETA_MINUTES_MAX) })
  .strict();
export type StartRequest = z.infer<typeof StartRequestSchema>;

/** POST /incidents/{id}/check-in: "still coming" with a new arrival time, or "I'm here". */
export const CheckInRequestSchema = z.union([
  z.object({ etaMinutes: z.number().int().min(1).max(ETA_MINUTES_MAX) }).strict(),
  z.object({ arrived: z.literal(true) }).strict(),
]);
export type CheckInRequest = z.infer<typeof CheckInRequestSchema>;

export const HAZARD_OUTCOMES = ['CLEARED', 'STILL_THERE', 'WORSE'] as const;
export type HazardOutcome = (typeof HAZARD_OUTCOMES)[number];

/** POST /incidents/{id}/finish: the lead submits the outcome (DEL-3). */
export const FinishRequestSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('DELIVERY'),
      quantityDelivered: z.number().int().min(0).max(200),
      note: z.string().trim().max(500).optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('HAZARD'),
      hazardState: z.enum(HAZARD_OUTCOMES),
      note: z.string().trim().max(500).optional(),
    })
    .strict(),
]);
export type FinishRequest = z.infer<typeof FinishRequestSchema>;

/** POST /incidents/{id}/confirm: received, or not received (DEL-4). */
export const ConfirmRequestSchema = z
  .object({
    received: z.boolean(),
    /** 1–5 stars for the delivery, given when confirming it arrived (added 21 Dec). */
    rating: z.number().int().min(1).max(5).optional(),
  })
  .strict();
export type ConfirmRequest = z.infer<typeof ConfirmRequestSchema>;

/** POST /incidents/{id}/cancel (reporter, OPEN or ASSIGNED). */
export const CancelRequestSchema = z
  .object({ reason: z.string().trim().max(500).optional() })
  .strict();
export type CancelRequest = z.infer<typeof CancelRequestSchema>;

export const INCIDENT_LIST_VIEWS = ['MINE', 'OFFERS', 'AREA'] as const;
export type IncidentListView = (typeof INCIDENT_LIST_VIEWS)[number];

/** GET /incidents (STA-2): my reports, my offers, or my area's list (volunteers and managers). */
export const ListIncidentsQuerySchema = PageQuerySchema.extend({
  view: z.enum(INCIDENT_LIST_VIEWS).default('MINE'),
  state: z.enum(INCIDENT_STATES).optional(),
  type: z.enum(REPORT_TYPES).optional(),
  category: z
    .enum([
      ...REPORT_CATEGORIES.HELP,
      ...REPORT_CATEGORIES.ROAD_BLOCK,
      ...REPORT_CATEGORIES.DISASTER,
    ])
    .optional(),
}).strict();
export type ListIncidentsQuery = z.infer<typeof ListIncidentsQuerySchema>;

// ------------------------------------------------------------------ responses

/** Buttons the caller may press now; the server checks again on every request. */
export const INCIDENT_ACTIONS = [
  'ACCEPT',
  'DECLINE',
  'START',
  'CHECK_IN',
  'RELEASE',
  'FINISH',
  'CONFIRM',
  'CANCEL',
  'VIEW_LOCATION',
] as const;
export type IncidentAction = (typeof INCIDENT_ACTIONS)[number];

/** One incident in a list: never an exact location (SAF-3), never the reporter's name. */
export interface IncidentSummary {
  incidentId: string;
  type: ReportType;
  category: ReportCategory;
  state: IncidentState;
  areaId: AreaId;
  /** Snapped to the 0.005° grid; null when the report had no point. */
  roundedLocation: LatLng | null;
  sensitive: boolean;
  placesTotal: number;
  placesTaken: number;
  needBy: string | null;
  unconfirmed: boolean;
  createdAt: string;
  updatedAt: string;
  /** For a volunteer's offers: rough distance from their duty base, or null if unknown. */
  roughDistanceM?: number | null;
  /** For a volunteer's offers (21 Dec, Orders): PENDING until they accept or decline it. */
  offerOutcome?: OfferOutcome;
  /** How many volunteers declined it (21 Dec); managers are told when this goes up. */
  declinedCount?: number;
}

export interface PlaceView {
  /** First name only, with the group that approved them (TRU-7). */
  displayName: string;
  approvedByGroup: string | null;
  state: PlaceState;
  isLead: boolean;
  eta: string | null;
  isMe: boolean;
}

export interface TimelineEntry {
  eventId: string;
  type: IncidentEventType;
  at: string;
  from: IncidentState | null;
  to: IncidentState | null;
  reason: EventReason;
  actorRole: ActorRole;
}

export interface IncidentDetail extends IncidentSummary {
  report: {
    quantity: number | null;
    people: number | null;
    description: string | null;
    hurtOrTrapped: string | null;
    stillHappening: string | null;
  };
  places: PlaceView[];
  outcome: {
    quantityDelivered: number | null;
    hazardState: HazardOutcome | null;
    note: string | null;
  } | null;
  isReporter: boolean;
  /** Who pays for it, if a helper does (added 21 Dec). */
  funding: Funding | null;
  /** The caller is that helper. */
  isFunder: boolean;
  /** The caller's own delivery video, if they delivered here (21 Dec). */
  proof: ProofView | null;
  myOffer: { wave: number; sentAt: string; outcome: OfferOutcome } | null;
  actions: IncidentAction[];
  timeline: TimelineEntry[];
}

/** GET /incidents/{id}/location, after the four checks (design §6.7). */
export interface ExactLocation {
  point: LatLng | null;
  accuracyM: number | null;
  landmark: string;
  meetingPoint: string | null;
  reporterStaying: boolean | null;
}

/** POST /reports response. */
export interface ReportReceipt {
  reportId: string;
  incident: IncidentSummary;
}

// ------------------------------------------------------------------ manager queue (MAN-1…MAN-3)

/**
 * Queue order (MAN-1): 1 complaints, 2 disasters, 3 sensitive releases, 4 worse than reported,
 * 5 escalations, 6 volunteer approvals. Lower comes first; ties are oldest first.
 */
export const QUEUE_KINDS = {
  COMPLAINT: 1,
  DISASTER: 2,
  SENSITIVE_RELEASE: 3,
  WORSE_THAN_REPORTED: 4,
  ESCALATED: 5,
  VOLUNTEER_APPLICATION: 6,
} as const;
export type QueueKind = keyof typeof QUEUE_KINDS;

export interface ManagerQueueItem {
  kind: QueueKind;
  priority: number;
  /** When it started waiting; ties in priority are oldest first. */
  since: string;
  incident: IncidentSummary | null;
  /** For VOLUNTEER_APPLICATION: who applied (first name only), handled at /manager/volunteers. */
  volunteer: { userId: string; displayName: string } | null;
}

export interface ManagerQueue {
  items: ManagerQueueItem[];
}

export const MANAGER_DECISION_ACTIONS = [
  'REOPEN',
  'CLOSE',
  'SET_PLACES',
  'RELEASE_LOCATION',
] as const;
export type ManagerDecisionAction = (typeof MANAGER_DECISION_ACTIONS)[number];

const decisionReason = z.string().trim().min(3).max(500);

/** POST /manager/incidents/{id}/decision. Every action needs a reason (MAN-3). */
export const ManagerDecisionRequestSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('REOPEN'), reason: decisionReason }).strict(),
  z.object({ action: z.literal('CLOSE'), reason: decisionReason }).strict(),
  z
    .object({
      action: z.literal('SET_PLACES'),
      places: z.number().int().min(PLACES_MIN).max(PLACES_MAX),
      reason: decisionReason,
    })
    .strict(),
  z.object({ action: z.literal('RELEASE_LOCATION'), reason: decisionReason }).strict(),
]);
export type ManagerDecisionRequest = z.infer<typeof ManagerDecisionRequestSchema>;

// ------------------------------------------------------------------ live tracking (21 Dec)

/**
 * PUT /incidents/{id}/tracking: the delivery partner's phone sends where it is, every ~15 s,
 * while they hold a place (from pick-up until delivered). Rounded to ~10 m before it is stored.
 */
export const LivePositionSchema = z
  .object({ point: LatLngSchema, accuracyM: z.number().min(0).max(10_000).optional() })
  .strict();
export type LivePosition = z.infer<typeof LivePositionSchema>;
/** Partner positions older than this are not shown. */
export const LIVE_POSITION_STALE_MINUTES = 5;
/** City riding speed for the time estimate, and the road-vs-straight-line factor. */
export const DELIVERY_SPEED_KMH = 20;
export const ROAD_FACTOR = 1.3;

/** GET /incidents/{id}/tracking: for the reporter and the delivery partner, Swiggy-style. */
export interface LiveTracking {
  pickedAt: IsoDateTime;
  startedAt: IsoDateTime | null;
  partner: { displayName: string; point: LatLng | null; at: IsoDateTime | null };
  /** The reporter's own spot, shown only to the reporter (the partner reads it via /location). */
  destination: LatLng | null;
  distanceM: number | null;
  etaMinutes: number | null;
}

/** GET /incidents/{id}/contact: names, the order, and the masked number both sides call. */
export interface DeliveryContact {
  reporter: { displayName: string };
  partner: { displayName: string } | null;
  order: { category: ReportCategory; quantity: number | null; people: number | null };
  /** The masked (Exotel) number, the same for both sides; null until calling is set up. */
  callNumber: string | null;
  canCall: boolean;
}
