// Ports of the notify domain. Adapters implement them with DynamoDB and API Gateway; tests use the
// in-memory versions in ../adapters/in-memory.ts, which must behave the same way. Owner: P3.
import type { InboxEntry, InboxQuery, LiveServerMessage, Page, UserId } from '@frostlink/shared';

/** Single-use tickets for opening the live connection (design §6.10). */
export interface TicketStore {
  /** Stores a ticket by its hash, never the ticket itself. */
  saveTicket(ticketHash: string, userId: UserId, expiresAt: Date): Promise<void>;
  /** Deletes the ticket and returns its user, or null if it is unknown, used or expired. */
  takeTicket(ticketHash: string, now: Date): Promise<UserId | null>;
}

export interface LiveConnection {
  userId: UserId;
  connectionId: string;
  openedAt: Date;
  expiresAt: Date;
}

/** Open WebSocket connections, findable by user (to push) and by connection (to close). */
export interface ConnectionStore {
  saveConnection(connection: LiveConnection): Promise<void>;
  findUserOf(connectionId: string): Promise<UserId | null>;
  deleteConnection(userId: UserId, connectionId: string): Promise<void>;
  /** Connection IDs of the user that have not expired yet. */
  listConnectionIds(userId: UserId, now: Date): Promise<string[]>;
}

export interface InboxStore {
  /** Saves the entry unless this user already has one for this event. True if it was new (NOT-5). */
  saveIfNew(userId: UserId, entry: InboxEntry): Promise<boolean>;
  /** Newest first; with `after`, only entries newer than that event (NOT-6). */
  list(userId: UserId, query: InboxQuery): Promise<Page<InboxEntry>>;
}

export type PushResult = 'SENT' | 'GONE';

/** Sends one message to one open connection, once. GONE means the connection no longer exists. */
export interface LivePusher {
  push(connectionId: string, message: LiveServerMessage): Promise<PushResult>;
}
