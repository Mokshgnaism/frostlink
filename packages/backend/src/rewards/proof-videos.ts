// Delivery videos in the private photos bucket, under proofs/ (added 21 Dec). Uploaded with a
// presigned POST (size and type enforced by S3), watched by a manager through a 5-minute link,
// and deleted for good as soon as the video is checked. A lifecycle rule also removes anything
// left under proofs/ after 2 days, in case a delete ever fails.
import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { PROOF_MAX_BYTES, type ProofLink, type Ulid, type UserId } from '@frostlink/shared';

const UPLOAD_SECONDS = 600;
const VIEW_SECONDS = 300;
const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

export const proofPrefix = (incidentId: Ulid, userId: UserId) => `proofs/${incidentId}/${userId}/`;

export interface ProofVideoStore {
  uploadLink(incidentId: Ulid, userId: UserId, contentType: string, now: Date): Promise<ProofLink>;
  exists(key: string): Promise<boolean>;
  viewUrl(key: string): Promise<string>;
  delete(key: string): Promise<void>;
}

export class S3ProofVideoStore implements ProofVideoStore {
  constructor(
    private readonly bucket: string,
    private readonly client: S3Client = new S3Client({}),
  ) {}

  async uploadLink(incidentId: Ulid, userId: UserId, contentType: string, now: Date) {
    const key = `${proofPrefix(incidentId, userId)}${randomUUID()}.${EXTENSIONS[contentType] ?? 'mp4'}`;
    const post = await createPresignedPost(this.client, {
      Bucket: this.bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, PROOF_MAX_BYTES],
        ['eq', '$Content-Type', contentType],
      ],
      Fields: { 'Content-Type': contentType },
      Expires: UPLOAD_SECONDS,
    });
    return {
      url: post.url,
      fields: post.fields,
      key,
      expiresAt: new Date(now.getTime() + UPLOAD_SECONDS * 1000).toISOString(),
    };
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  viewUrl(key: string): Promise<string> {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: VIEW_SECONDS,
    });
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** For tests: remembers which keys exist. */
export class InMemoryProofVideoStore implements ProofVideoStore {
  readonly keys = new Set<string>();
  readonly deleted: string[] = [];

  uploadLink(incidentId: Ulid, userId: UserId, _contentType: string, now: Date) {
    const key = `${proofPrefix(incidentId, userId)}${randomUUID()}.mp4`;
    return Promise.resolve({
      url: 'https://upload.test',
      fields: {},
      key,
      expiresAt: now.toISOString(),
    });
  }

  exists(key: string) {
    return Promise.resolve(this.keys.has(key));
  }

  viewUrl(key: string) {
    return Promise.resolve(`https://view.test/${key}`);
  }

  delete(key: string) {
    this.keys.delete(key);
    this.deleted.push(key);
    return Promise.resolve();
  }
}
