// POST /photo-links (design §6.12). P1 serves kind PROFILE for the volunteer application;
// P2 adds incident photo kinds. Every call is a new link, so it is not replayed.
import { ok, withApi } from '@frostlink/backend';
import { PhotoLinkRequestSchema } from '@frostlink/shared';
import { apiDeps, userPorts } from '../adapters/wiring.ts';
import { createPhotoLink } from '../domain/user-use-cases.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', body: PhotoLinkRequestSchema, idempotent: false },
  async ({ user, body, now }) => ok(await createPhotoLink(userPorts, user, body, now)),
);
