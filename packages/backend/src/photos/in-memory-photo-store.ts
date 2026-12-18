// In-memory PhotoStore for tests.
import type { PhotoKind, PhotoLink, UserId } from '@frostlink/shared';
import { maxBytes, profilePhotoPrefix, type PhotoStore } from './photo-store.ts';

export class InMemoryPhotoStore implements PhotoStore {
  private next = 0;

  uploadLink(kind: PhotoKind, ownerId: UserId, now: Date): Promise<PhotoLink> {
    this.next += 1;
    return Promise.resolve({
      url: 'https://photos.test/upload',
      fields: {},
      key: `${profilePhotoPrefix(ownerId)}${String(this.next)}.jpg`,
      maxBytes: maxBytes(kind),
      expiresAt: new Date(now.getTime() + 300_000).toISOString(),
    });
  }

  viewUrl(key: string | null): Promise<string | null> {
    return Promise.resolve(key ? `https://photos.test/view/${key}` : null);
  }
}
