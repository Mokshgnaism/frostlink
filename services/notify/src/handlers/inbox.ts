// GET /inbox?after=<eventId>: messages the app missed while closed (NOT-3, NOT-6). Owner: P3.
import { ok, withApi } from '@frostlink/backend';
import { InboxQuerySchema } from '@frostlink/shared';
import { apiDeps, inbox } from '../adapters/wiring.ts';
import { listInbox } from '../domain/inbox.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', query: InboxQuerySchema },
  async ({ user, query }) => ok(await listInbox(inbox, user.userId, query)),
);
