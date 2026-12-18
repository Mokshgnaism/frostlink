// POST /live/ticket: a 60-second, single-use ticket for opening the live connection (design §6.10).
// Owner: P3.
import { ok, withApi } from '@frostlink/backend';
import { apiDeps, tickets } from '../adapters/wiring.ts';
import { issueTicket } from '../domain/live-connections.ts';

export const handler = withApi(apiDeps, { auth: 'ANY' }, async ({ user, now }) =>
  ok(await issueTicket(tickets, user.userId, now)),
);
