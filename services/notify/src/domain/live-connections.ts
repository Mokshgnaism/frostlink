// Opening and closing the live connection with a single-use ticket (design §6.10). Owner: P3.
// Browsers cannot send headers on a WebSocket, so the app swaps its JWT for a 60-second ticket
// (POST /live/ticket) and connects with ?ticket=. No JWT ever appears in a URL or a log.
import { createHash, randomBytes } from 'node:crypto';
import {
  DomainError,
  LIVE_CONNECTION_TTL_SECONDS,
  LIVE_TICKET_TTL_SECONDS,
  LiveTicketValueSchema,
  type LiveTicket,
  type UserId,
} from '@frostlink/shared';
import type { ConnectionStore, TicketStore } from './ports.ts';

const TICKET_BYTES = 32;

/** The stored key of a ticket: a leaked table row cannot be used to connect. */
export function hashTicket(ticket: string): string {
  return createHash('sha256').update(ticket).digest('hex');
}

/** Issues a new single-use ticket for the signed-in user. */
export async function issueTicket(
  tickets: TicketStore,
  userId: UserId,
  now: Date,
  random: (size: number) => Buffer = randomBytes,
): Promise<LiveTicket> {
  const ticket = random(TICKET_BYTES).toString('base64url');
  const expiresAt = new Date(now.getTime() + LIVE_TICKET_TTL_SECONDS * 1000);
  await tickets.saveTicket(hashTicket(ticket), userId, expiresAt);
  return { ticket, expiresAt: expiresAt.toISOString() };
}

/** Uses up the ticket and records the connection. Throws UNAUTHENTICATED for a bad ticket. */
export async function openConnection(
  ports: { tickets: TicketStore; connections: ConnectionStore },
  input: { ticket: string | undefined; connectionId: string },
  now: Date,
): Promise<UserId> {
  const parsed = LiveTicketValueSchema.safeParse(input.ticket);
  if (!parsed.success) {
    throw new DomainError('UNAUTHENTICATED', 'A live ticket is required');
  }
  const userId = await ports.tickets.takeTicket(hashTicket(parsed.data), now);
  if (!userId) {
    throw new DomainError('UNAUTHENTICATED', 'The live ticket is unknown, used or expired');
  }
  await ports.connections.saveConnection({
    userId,
    connectionId: input.connectionId,
    openedAt: now,
    expiresAt: new Date(now.getTime() + LIVE_CONNECTION_TTL_SECONDS * 1000),
  });
  return userId;
}

/** Forgets a closed connection. Closing an unknown connection does nothing. */
export async function closeConnection(
  connections: ConnectionStore,
  connectionId: string,
): Promise<void> {
  const userId = await connections.findUserOf(connectionId);
  if (userId) await connections.deleteConnection(userId, connectionId);
}
