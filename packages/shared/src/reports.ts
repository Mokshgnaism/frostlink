// POST /reports request (REP-1…REP-6). Draft by P1 so the web form can be built; the intake
// owner (P3) and the incident owner (P2) may change it. See AGENT_COMMUNICATION.md.
import { z } from 'zod';
import { LatLngSchema } from './common.ts';

export const REPORT_TYPES = ['HELP', 'ROAD_BLOCK', 'DISASTER'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** Categories per type, from the requirements' "Report categories" tables. */
export const REPORT_CATEGORIES = {
  HELP: ['BLANKETS', 'WARM_CLOTHES', 'FOOD', 'TRANSPORT'],
  ROAD_BLOCK: ['FOG', 'ACCIDENT', 'SNOW_ICE', 'FALLEN_OBJECT', 'LANDSLIDE_ROAD'],
  DISASTER: ['FIRE', 'GAS_SMOKE', 'AVALANCHE', 'COLLAPSE', 'FLOOD_STORM', 'COLD_EMERGENCY'],
} as const satisfies Record<ReportType, readonly string[]>;
export type ReportCategory = (typeof REPORT_CATEGORIES)[ReportType][number];

export const YES_NO_UNSURE = ['YES', 'NO', 'NOT_SURE'] as const;
export type YesNoUnsure = (typeof YES_NO_UNSURE)[number];

/** Road blocks and disasters need at least this much description (requirements, "Report categories"). */
export const HAZARD_DESCRIPTION_MIN = 20;
export const REPORT_QUANTITY_MAX = 200;
export const REPORT_PEOPLE_MAX = 200;
export const LANDMARK_MAX = 200;
/** A GPS fix worse than this is shown as rough; the landmark becomes required (REP-3). */
export const ROUGH_FIX_M = 100;

/**
 * Where the report is (REP-3). `point` is absent when GPS was denied and no pin was set;
 * then the landmark note must say where. `accuracyM` is the phone's reported accuracy.
 */
export const ReportLocationSchema = z
  .object({
    point: LatLngSchema.optional(),
    accuracyM: z.number().min(0).max(100_000).optional(),
    source: z.enum(['GPS', 'PIN', 'NONE']),
    landmark: z.string().trim().max(LANDMARK_MAX),
  })
  .strict()
  .superRefine((location, context) => {
    const needsLandmark =
      !location.point || (location.accuracyM !== undefined && location.accuracyM > ROUGH_FIX_M);
    if (needsLandmark && location.landmark.length < 3) {
      context.addIssue({
        code: 'custom',
        path: ['landmark'],
        message: 'Add a landmark so a volunteer can find it',
      });
    }
  });
export type ReportLocation = z.infer<typeof ReportLocationSchema>;

const common = {
  location: ReportLocationSchema,
  photoKey: z.string().min(1).max(300).optional(),
};

const hazard = {
  description: z.string().trim().min(HAZARD_DESCRIPTION_MIN).max(1000),
  hurtOrTrapped: z.enum(YES_NO_UNSURE),
  stillHappening: z.enum(YES_NO_UNSURE),
};

export const CreateReportRequestSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('HELP'),
      category: z.enum(REPORT_CATEGORIES.HELP),
      quantity: z.number().int().min(1).max(REPORT_QUANTITY_MAX),
      people: z.number().int().min(1).max(REPORT_PEOPLE_MAX),
      needBy: z.iso.datetime(),
      description: z.string().trim().max(1000).optional(),
      /** REP-5: a child, someone alone, or a private home. YES or NOT_SURE marks it sensitive. */
      sensitive: z.enum(YES_NO_UNSURE),
      /** REP-6 */
      reporterStaying: z.boolean(),
      meetingPoint: z.string().trim().max(LANDMARK_MAX).optional(),
      ...common,
    })
    .strict(),
  z
    .object({
      type: z.literal('ROAD_BLOCK'),
      category: z.enum(REPORT_CATEGORIES.ROAD_BLOCK),
      ...hazard,
      ...common,
    })
    .strict(),
  z
    .object({
      type: z.literal('DISASTER'),
      category: z.enum(REPORT_CATEGORIES.DISASTER),
      ...hazard,
      ...common,
    })
    .strict(),
]);
export type CreateReportRequest = z.infer<typeof CreateReportRequestSchema>;

/** REP-4: show Call 112 before the rest of the form. */
export function needsEmergencyCall(type: ReportType, hurtOrTrapped?: YesNoUnsure): boolean {
  return type === 'DISASTER' || hurtOrTrapped === 'YES';
}
