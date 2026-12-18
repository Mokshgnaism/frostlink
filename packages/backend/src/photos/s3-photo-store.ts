// S3 implementation of PhotoStore. The bucket is private; only presigned links reach it.
import { randomUUID } from 'node:crypto';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { PhotoKind, PhotoLink, UserId } from '@frostlink/shared';
import {
  UPLOAD_LINK_SECONDS,
  VIEW_LINK_SECONDS,
  maxBytes,
  profilePhotoPrefix,
  type PhotoStore,
} from './photo-store.ts';

export class S3PhotoStore implements PhotoStore {
  constructor(
    private readonly bucket: string,
    private readonly client: S3Client = new S3Client({}),
  ) {}

  async uploadLink(kind: PhotoKind, ownerId: UserId, now: Date): Promise<PhotoLink> {
    const key = `${profilePhotoPrefix(ownerId)}${randomUUID()}.jpg`;
    const limit = maxBytes(kind);
    const post = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, limit],
        ['eq', '$Content-Type', 'image/jpeg'],
      ],
      Fields: { 'Content-Type': 'image/jpeg' },
      Expires: UPLOAD_LINK_SECONDS,
    });
    return {
      url: post.url,
      fields: post.fields,
      key,
      maxBytes: limit,
      expiresAt: new Date(now.getTime() + UPLOAD_LINK_SECONDS * 1000).toISOString(),
    };
  }

  async viewUrl(key: string | null): Promise<string | null> {
    if (!key) return null;
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: VIEW_LINK_SECONDS,
    });
  }
}
