// POST /photo-links (design §6.12): a presigned S3 POST for one JPEG. P1 added kind PROFILE
// for the volunteer application; P2 adds the incident kinds (help, scene) to this schema.
import { z } from 'zod';

export const PHOTO_KINDS = ['PROFILE'] as const;
export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** Upload limits per kind, in bytes. */
export const PHOTO_MAX_BYTES: Record<PhotoKind, number> = {
  PROFILE: 2 * 1024 * 1024,
};

export const PhotoLinkRequestSchema = z.object({ kind: z.enum(PHOTO_KINDS) }).strict();
export type PhotoLinkRequest = z.infer<typeof PhotoLinkRequestSchema>;

/** POST the file as multipart form data to `url` with `fields` first, then `file`. */
export interface PhotoLink {
  url: string;
  fields: Record<string, string>;
  /** Send this as `photoKey` in the request that uses the photo. */
  key: string;
  maxBytes: number;
  expiresAt: string;
}
