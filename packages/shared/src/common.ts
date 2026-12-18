// Common building blocks for every API (docs/api/README.md §3, §5).
import { z } from 'zod';

/** ULID: 26 Crockford base-32 characters. Used for every ID except users. */
export const UlidSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, 'Expected a ULID');
export type Ulid = z.infer<typeof UlidSchema>;

/** A user ID is the Cognito `sub` (a UUID). */
export const UserIdSchema = z.uuid();
export type UserId = z.infer<typeof UserIdSchema>;

/** UTC timestamp ending in "Z" (QUA-5). */
export const IsoDateTimeSchema = z.iso.datetime();
export type IsoDateTime = z.infer<typeof IsoDateTimeSchema>;

export const LatLngSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .strict();
export type LatLng = z.infer<typeof LatLngSchema>;

/** Pilot area ID, e.g. "iitism-campus". */
export const AreaIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Expected a kebab-case area ID')
  .max(40);
export type AreaId = z.infer<typeof AreaIdSchema>;

/** Free text a manager must give for every decision (MAN-3). */
export const ReasonSchema = z.string().trim().min(3).max(500);

/** A person as other users may see them. */
export interface PersonRef {
  userId: UserId;
  displayName: string;
}

/** A page of results (docs/api/README.md §3). */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
