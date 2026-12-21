// Users, volunteers, approvals, managers and areas (P1; docs/api/p1-platform-auth.md).
import { z } from 'zod';
import type { IdentityView } from './identity.ts';
import {
  AreaIdSchema,
  LatLngSchema,
  PageQuerySchema,
  ReasonSchema,
  UserIdSchema,
  type AreaId,
  type IsoDateTime,
  type LatLng,
  type PersonRef,
  type Ulid,
  type UserId,
} from './common.ts';

// ------------------------------------------------------------------ enums

export const ROLES = ['MEMBER', 'MANAGER', 'ADMIN'] as const;
export type Role = (typeof ROLES)[number];

export const VOLUNTEER_STATUSES = ['NOT_APPLIED', 'APPLICANT', 'APPROVED', 'TRUSTED'] as const;
export type VolunteerStatus = (typeof VOLUNTEER_STATUSES)[number];

export const JOB_TYPES = ['BLANKETS', 'WARM_CLOTHES', 'FOOD', 'TRANSPORT', 'HAZARD_CHECK'] as const;
export const JobTypeSchema = z.enum(JOB_TYPES);
export type JobType = (typeof JOB_TYPES)[number];

/** The TYPE of ID a manager checked. Never the number or a copy (TRU-3). */
export const ID_TYPES = [
  'AADHAAR',
  'PAN',
  'VOTER_ID',
  'DRIVING_LICENCE',
  'PASSPORT',
  'COLLEGE_ID',
  'OTHER_GOVT_ID',
] as const;
export type IdType = (typeof ID_TYPES)[number];

export const MEETING_MODES = ['IN_PERSON', 'VIDEO_CALL'] as const;
export type MeetingMode = (typeof MEETING_MODES)[number];

// MAKE_/REMOVE_DELIVERY_PARTNER (21 Dec): only delivery partners get Orders and new-order alerts.
export const VOLUNTEER_DECISION_ACTIONS = [
  'APPROVE',
  'MAKE_TRUSTED',
  'REJECT',
  'SUSPEND',
  'MAKE_DELIVERY_PARTNER',
  'REMOVE_DELIVERY_PARTNER',
] as const;

/** Profile gender (21 Dec): private, only ever shown to the person themselves. */
export const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;
export type Gender = (typeof GENDERS)[number];
export type VolunteerDecisionAction = (typeof VOLUNTEER_DECISION_ACTIONS)[number];

// ------------------------------------------------------------------ limits

export const TRAVEL_KM_MIN = 1;
export const TRAVEL_KM_MAX = 10;
export const DUTY_HOURS = 4;
/**
 * Duty cells (21 Dec): on-duty volunteers are indexed by the geohash cell of their duty base
 * (precision 4, about 39 × 20 km), not by pilot area, so matching works anywhere. A search
 * reads only the cells within MATCH_RADIUS_KM of the report.
 */
export const DUTY_CELL_PRECISION = 4;
export const dutyCellKey = (geohash: string) => `CELL#${geohash}`;
export const APPROVAL_DAYS = 90;
/** Duty base is rounded to 0.001° (~100 m) before it is stored (SAF-8, design §5.4). */
export const DUTY_BASE_ROUNDING_DEGREES = 0.001;
/** Home locations are rounded to 0.001° (~100 m) before they are stored (HOM-1). */
export const HOME_ROUNDING_DEGREES = 0.001;
/** Disasters and road blocks alert opted-in users whose home is this close (HOM-2). */
export const HOME_ALERT_RADIUS_M = 1000;
/** Geohash precision of the byHomeCell index (≈ 4.9 km cells; a 1 km circle needs ≤ 9 of them). */
export const HOME_CELL_PRECISION = 5;

/** Version of the safety rules shown on the application screen (apps/web, locales apply.rules). */
export const SAFETY_RULES_VERSION = '2026-12-18';

/** The pilot needs at least this many managers per area (p1 doc §3.8). */
export const MIN_MANAGERS_PER_AREA = 2;

// ------------------------------------------------------------------ requests

const jobTypeList = z
  .array(JobTypeSchema)
  .min(1)
  .refine((list) => new Set(list).size === list.length, 'Job types must not repeat');

const areaIdList = z
  .array(AreaIdSchema)
  .min(1)
  .refine((list) => new Set(list).size === list.length, 'Areas must not repeat');

/** PUT /me (VOL-1, VOL-2). Every field is optional. */
/**
 * The user pool's password policy (services/core/template.yaml): 12+ characters with a small
 * letter, a capital letter and a number. The web form checks the same rule.
 */
export const PasswordSchema = z
  .string()
  .min(12)
  .max(256)
  .regex(/[a-z]/, 'Needs a small letter')
  .regex(/[A-Z]/, 'Needs a capital letter')
  .regex(/[0-9]/, 'Needs a number');

/** A phone number in international form, e.g. +919876543210 (sign-up and log-in, 21 Dec). */
export const PhoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use the form +919876543210');

/** POST /auth/lookup (public, 21 Dec): which account a phone number logs in to. */
export const AccountLookupRequestSchema = z.object({ phone: PhoneSchema }).strict();
export type AccountLookupRequest = z.infer<typeof AccountLookupRequestSchema>;
export interface AccountLookup {
  /**
   * The Cognito username to log in with. An unknown number gets a made-up one that looks the
   * same, so this endpoint never tells anyone which numbers have accounts.
   */
  username: string;
}

/** FrostLink's own sign-in code (Forgot password): 6 digits, 3 tries, within 5 minutes. */
export const LOGIN_CODE_DIGITS = 6;
export const LOGIN_CODE_TRIES = 3;

/** PUT /me/phone (21 Dec): change the phone number used to log in. */
export const SetPhoneRequestSchema = z.object({ phone: PhoneSchema }).strict();

/** PUT /me/password (added 21 Dec): set a password after signing in with the email code. */
export const SetPasswordRequestSchema = z.object({ password: PasswordSchema }).strict();
export type SetPasswordRequest = z.infer<typeof SetPasswordRequestSchema>;

export const UpdateMeRequestSchema = z
  .object({
    displayName: z.string().trim().min(1).max(40).optional(),
    preferences: z
      .object({
        travelKm: z.number().int().min(TRAVEL_KM_MIN).max(TRAVEL_KM_MAX).optional(),
        offersNow: z.array(JobTypeSchema).optional(),
      })
      .strict()
      .optional(),
    /** Opt in to alerts near home with a point, or send null to delete it (HOM-1). */
    home: LatLngSchema.nullable().optional(),
    /** Profile (21 Dec): full name, the two addresses (null clears one), and a profile photo
     * uploaded through POST /photo-links. Addresses are never shown to anyone else. */
    fullName: z.string().trim().min(2).max(80).optional(),
    permanentAddress: z.string().trim().max(300).nullable().optional(),
    currentAddress: z.string().trim().max(300).nullable().optional(),
    photoKey: z.string().min(1).max(300).optional(),
    /** ISO 3166 country the person lives in, e.g. IN (21 Dec); null clears it. */
    country: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable()
      .optional(),
    gender: z.enum(GENDERS).nullable().optional(),
    duty: z
      .discriminatedUnion('onDuty', [
        z.object({ onDuty: z.literal(true), base: LatLngSchema }).strict(),
        z.object({ onDuty: z.literal(false) }).strict(),
      ])
      .optional(),
  })
  .strict();
export type UpdateMeRequest = z.infer<typeof UpdateMeRequestSchema>;

/** POST /volunteer-applications: step 1 of approval. */
export const VolunteerApplicationRequestSchema = z
  .object({
    fullName: z.string().trim().min(2).max(80),
    displayName: z.string().trim().min(1).max(40),
    photoKey: z.string().min(1).max(300),
    organisation: z.string().trim().min(2).max(100),
    areaId: AreaIdSchema,
    helpOffered: jobTypeList,
    ageConfirmed18Plus: z.literal(true),
    safetyRulesAccepted: z.literal(true),
    safetyRulesVersion: z.string().min(1).max(20),
  })
  .strict();
export type VolunteerApplicationRequest = z.infer<typeof VolunteerApplicationRequestSchema>;

/** POST /manager/volunteers/{userId}/decision (TRU-2, TRU-3, MAN-3). */
export const VolunteerDecisionRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('APPROVE'),
      meetingMode: z.enum(MEETING_MODES),
      idTypeChecked: z.enum(ID_TYPES),
      reference: z
        .object({
          name: z.string().trim().min(2).max(80),
          relation: z.string().trim().min(2).max(80),
        })
        .strict(),
      areaIds: areaIdList,
      jobTypes: jobTypeList,
      reason: ReasonSchema,
    })
    .strict(),
  z.object({ action: z.literal('MAKE_TRUSTED'), reason: ReasonSchema }).strict(),
  z.object({ action: z.literal('REJECT'), reason: ReasonSchema }).strict(),
  z.object({ action: z.literal('SUSPEND'), reason: ReasonSchema }).strict(),
  z.object({ action: z.literal('MAKE_DELIVERY_PARTNER'), reason: ReasonSchema }).strict(),
  z.object({ action: z.literal('REMOVE_DELIVERY_PARTNER'), reason: ReasonSchema }).strict(),
]);
export type VolunteerDecisionRequest = z.infer<typeof VolunteerDecisionRequestSchema>;

/** POST /admin/managers (MAN-4). */
export const ManagerChangeRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('APPOINT'),
      email: z.email(),
      group: z.string().trim().min(2).max(100),
      areaIds: areaIdList,
      reason: ReasonSchema,
    })
    .strict(),
  z.object({ action: z.literal('REMOVE'), userId: UserIdSchema, reason: ReasonSchema }).strict(),
]);
export type ManagerChangeRequest = z.infer<typeof ManagerChangeRequestSchema>;

/** Status filter for GET /manager/volunteers. SUSPENDED means "any level, suspended". */
export const VOLUNTEER_LIST_STATUSES = ['APPLICANT', 'APPROVED', 'TRUSTED', 'SUSPENDED'] as const;
export type VolunteerListStatus = (typeof VOLUNTEER_LIST_STATUSES)[number];

/** GET /manager/volunteers query string. */
export const ListVolunteersQuerySchema = PageQuerySchema.extend({
  areaId: AreaIdSchema.optional(),
  status: z.enum(VOLUNTEER_LIST_STATUSES).optional(),
}).strict();
export type ListVolunteersQuery = z.infer<typeof ListVolunteersQuerySchema>;

/** Path parameters of /manager/volunteers/{userId}. */
export const VolunteerParamsSchema = z.object({ userId: UserIdSchema }).strict();
export type VolunteerParams = z.infer<typeof VolunteerParamsSchema>;

// ------------------------------------------------------------------ responses

export interface ApprovalSummary {
  areaIds: AreaId[];
  jobTypes: JobType[];
  approvedBy: PersonRef & { group: string };
  approvedAt: IsoDateTime;
  expiresAt: IsoDateTime;
}

export interface VolunteerSelf {
  status: Exclude<VolunteerStatus, 'NOT_APPLIED'>;
  suspended: boolean;
  applicationAreaId: AreaId;
  applicationSubmittedAt: IsoDateTime;
  approval: ApprovalSummary | null;
  preferences: { travelKm: number; offersNow: JobType[] };
  duty: { onDuty: boolean; until: IsoDateTime | null; base: LatLng | null };
  activeIncidentId: Ulid | null;
  confirmedJobs: number;
  /** A manager made them a delivery partner (21 Dec): they get Orders and new-order alerts. */
  deliveryPartner: boolean;
}

/** GET /me */
export interface Me {
  userId: UserId;
  email: string;
  displayName: string | null;
  photoUrl: string | null;
  /** Profile (21 Dec). Only ever shown to the person themselves. */
  fullName: string | null;
  permanentAddress: string | null;
  currentAddress: string | null;
  country: string | null;
  /** Private (21 Dec). */
  gender: Gender | null;
  /** Verified with a government ID through DigiLocker (21 Dec). */
  verified: boolean;
  identity: IdentityView;
  role: Role;
  managerOf: AreaId[];
  managerGroup: string | null;
  openReports: number;
  /** The user's own saved home (rounded to ~100 m), or null when not opted in (HOM-1). */
  home: LatLng | null;
  volunteer: VolunteerSelf | null;
  createdAt: IsoDateTime;
}

export interface VolunteerSummary {
  userId: UserId;
  fullName: string;
  displayName: string;
  /** Presigned, 5 minutes. Null until profile photos exist (POST /photo-links, P2). */
  photoUrl: string | null;
  organisation: string;
  areaId: AreaId;
  status: Exclude<VolunteerStatus, 'NOT_APPLIED'>;
  suspended: boolean;
  helpOffered: JobType[];
  submittedAt: IsoDateTime;
  approvalExpiresAt: IsoDateTime | null;
  confirmedJobs: number;
  deliveryPartner: boolean;
}

export interface ApprovalRecord {
  approvedBy: PersonRef;
  approvedAt: IsoDateTime;
  meetingMode: MeetingMode;
  idTypeChecked: IdType;
  reference: { name: string; relation: string };
  areaIds: AreaId[];
  jobTypes: JobType[];
  level: 'APPROVED' | 'TRUSTED';
  expiresAt: IsoDateTime;
}

export interface DecisionRecord {
  action: VolunteerDecisionAction;
  by: PersonRef;
  at: IsoDateTime;
  reason: string;
}

export interface VolunteerDetail extends VolunteerSummary {
  application: Omit<VolunteerApplicationRequest, 'photoKey'>;
  approvals: ApprovalRecord[];
  decisions: DecisionRecord[];
}

export interface ManagerSummary {
  userId: UserId;
  displayName: string | null;
  email: string;
  group: string;
  areaIds: AreaId[];
  appointedBy: PersonRef;
  appointedAt: IsoDateTime;
  /** The admin, listed with the managers (21 Dec): manages every area, can't be removed here. */
  isAdmin: boolean;
}

export interface Area {
  areaId: AreaId;
  name: string;
  centre: LatLng;
  radiusM: number;
  managerGroups: string[];
}

export interface VolunteerList {
  items: VolunteerSummary[];
  nextCursor: string | null;
}

export interface ManagerList {
  items: ManagerSummary[];
}

export interface AreaList {
  items: Area[];
}
