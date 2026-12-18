// Photos in S3 (design §6.12). Upload links are presigned POSTs limited to one JPEG of the
// kind's size; view links are presigned GETs that last 5 minutes. Owner: P1 (PROFILE kind).
import { PHOTO_MAX_BYTES, type PhotoKind, type PhotoLink, type UserId } from '@frostlink/shared';

export const UPLOAD_LINK_SECONDS = 5 * 60;
export const VIEW_LINK_SECONDS = 5 * 60;

/** Profile photos live under the owner's ID, so a key proves whose photo it is. */
export function profilePhotoPrefix(userId: UserId): string {
  return `profile/${userId}/`;
}

export interface PhotoStore {
  uploadLink(kind: PhotoKind, ownerId: UserId, now: Date): Promise<PhotoLink>;
  /** A short-lived link to show the photo, or null when there is no photo. */
  viewUrl(key: string | null): Promise<string | null>;
}

export function maxBytes(kind: PhotoKind): number {
  return PHOTO_MAX_BYTES[kind];
}
