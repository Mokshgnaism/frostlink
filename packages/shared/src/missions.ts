// Warmth Missions (MIS-1…MIS-7) and mission requests (MRQ-1…MRQ-3, added 20 Dec).
// Plan: docs/plans/social-and-warmth-missions.md. Owner: unassigned; started by P1.
import { z } from 'zod';
import {
  AreaIdSchema,
  IsoDateTimeSchema,
  LatLngSchema,
  ReasonSchema,
  UlidSchema,
  type AreaId,
  type IsoDateTime,
  type LatLng,
  type PersonRef,
  type Ulid,
} from './common.ts';

export const MISSION_TYPES = ['COLLECT', 'COOK', 'VISIT', 'GATHER'] as const;
export type MissionType = (typeof MISSION_TYPES)[number];
export const MissionTypeSchema = z.enum(MISSION_TYPES);

/** What the goal is counted in, per type (requirements, Warmth Missions table). */
export const MISSION_UNITS = {
  COLLECT: 'ITEMS',
  COOK: 'MEALS',
  VISIT: 'HOMES',
  GATHER: 'GUESTS',
} as const satisfies Record<MissionType, string>;
export type MissionUnit = (typeof MISSION_UNITS)[MissionType];

export const MISSION_STATES = ['OPEN', 'FINISHED'] as const;
export type MissionState = (typeof MISSION_STATES)[number];

export const MAX_MISSION_ROLES = 4;
export const MAX_ROLE_PLACES = 50;
export const MAX_MISSION_GOAL = 5000;
export const MAX_PLEDGE_QUANTITY = 500;
export const MISSION_IDEA_MIN = 20;
export const MISSION_IDEA_MAX = 280;

const titleSchema = z.string().trim().min(4).max(80);
const placeNameSchema = z.string().trim().min(3).max(120);

export const MissionRoleInputSchema = z
  .object({
    name: z.string().trim().min(2).max(40),
    places: z.number().int().min(1).max(MAX_ROLE_PLACES),
  })
  .strict();

/** POST /missions (MIS-1). */
export const CreateMissionRequestSchema = z
  .object({
    areaId: AreaIdSchema,
    type: MissionTypeSchema,
    title: titleSchema,
    goal: z.number().int().min(1).max(MAX_MISSION_GOAL),
    startsAt: IsoDateTimeSchema,
    /** A public landmark people can find. */
    placeName: placeNameSchema,
    /**
     * Optional map point of that public place, so Home can say "1.2 km away" (added 21 Dec).
     * Stored rounded to about 100 m. It is a venue, never a person's location (SAF-3).
     */
    point: LatLngSchema.optional(),
    roles: z
      .array(MissionRoleInputSchema)
      .min(1)
      .max(MAX_MISSION_ROLES)
      .refine(
        (roles) => new Set(roles.map((role) => role.name.toLowerCase())).size === roles.length,
        'Role names must differ',
      ),
    notes: z.string().trim().max(500).default(''),
    /** The mission request this answers (MRQ-3); it becomes HOSTED. */
    requestId: UlidSchema.optional(),
  })
  .strict();
export type CreateMissionRequest = z.infer<typeof CreateMissionRequestSchema>;

export const MissionParamsSchema = z.object({ missionId: UlidSchema }).strict();
export const PledgeParamsSchema = z
  .object({ missionId: UlidSchema, pledgeId: UlidSchema })
  .strict();
export const AreaQuerySchema = z.object({ areaId: AreaIdSchema }).strict();

/** POST /missions/{id}/join (MIS-2). */
export const JoinMissionRequestSchema = z.object({ roleId: z.string().min(1).max(10) }).strict();

/** POST /missions/{id}/pledges (MIS-3). */
export const PledgeRequestSchema = z
  .object({
    quantity: z.number().int().min(1).max(MAX_PLEDGE_QUANTITY),
    note: z.string().trim().max(140).default(''),
  })
  .strict();
export type PledgeRequest = z.infer<typeof PledgeRequestSchema>;

/** POST /missions/{id}/pledges/{pledgeId}/confirm: the host counts what actually arrived. */
export const ConfirmPledgeRequestSchema = z
  .object({ quantity: z.number().int().min(0).max(MAX_PLEDGE_QUANTITY) })
  .strict();

export interface MissionRole {
  roleId: string;
  name: string;
  places: number;
  taken: number;
}

export interface MissionSummary {
  missionId: Ulid;
  areaId: AreaId;
  type: MissionType;
  unit: MissionUnit;
  title: string;
  goal: number;
  startsAt: IsoDateTime;
  placeName: string;
  /** The venue, rounded to about 100 m; null for missions hosted before 21 Dec. */
  point: LatLng | null;
  state: MissionState;
  host: PersonRef;
  pledged: number;
  confirmed: number;
  roles: MissionRole[];
  createdAt: IsoDateTime;
  finishedAt: IsoDateTime | null;
}

export const PLEDGE_STATES = ['PLEDGED', 'CONFIRMED'] as const;
export type PledgeState = (typeof PLEDGE_STATES)[number];

export interface Pledge {
  pledgeId: Ulid;
  person: PersonRef;
  quantity: number;
  note: string;
  state: PledgeState;
  confirmedQuantity: number | null;
  createdAt: IsoDateTime;
}

export interface MissionMember {
  person: PersonRef;
  roleId: string;
}

export interface MissionDetail extends MissionSummary {
  notes: string;
  requestId: Ulid | null;
  members: MissionMember[];
  pledges: Pledge[];
  /** The caller's role, if any. */
  myRoleId: string | null;
  /** The caller may confirm pledges and finish (host or area manager). */
  canManage: boolean;
}

export interface MissionList {
  items: MissionSummary[];
}

// ---------------------------------------------------------------- mission requests (MRQ)

export const MISSION_REQUEST_STATES = ['OPEN', 'HOSTED', 'DECLINED'] as const;
export type MissionRequestState = (typeof MISSION_REQUEST_STATES)[number];

/** POST /mission-requests (MRQ-1). */
export const CreateMissionAskSchema = z
  .object({
    areaId: AreaIdSchema,
    type: MissionTypeSchema,
    idea: z.string().trim().min(MISSION_IDEA_MIN).max(MISSION_IDEA_MAX),
    /** "By" date, e.g. before the cold wave; optional. */
    wantedBy: IsoDateTimeSchema.optional(),
  })
  .strict();
export type CreateMissionAsk = z.infer<typeof CreateMissionAskSchema>;

export const MissionAskParamsSchema = z.object({ requestId: UlidSchema }).strict();
export const DeclineMissionAskSchema = z.object({ reason: ReasonSchema }).strict();

export interface MissionAsk {
  requestId: Ulid;
  areaId: AreaId;
  type: MissionType;
  idea: string;
  wantedBy: IsoDateTime | null;
  asker: PersonRef;
  supporters: number;
  /** The caller already said "I'd join". */
  supportedByMe: boolean;
  state: MissionRequestState;
  missionId: Ulid | null;
  declineReason: string | null;
  createdAt: IsoDateTime;
}

export interface MissionAskList {
  items: MissionAsk[];
}
