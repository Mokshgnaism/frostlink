// In-memory ports for domain tests. They must behave like the DynamoDB adapters (Liskov). Owner: P3.
import type { InboxEntry, InboxQuery, LiveServerMessage, Page, UserId } from '@frostlink/shared';
import type {
  ConnectionStore,
  InboxStore,
  LiveConnection,
  LivePusher,
  PushResult,
  TicketStore,
} from '../domain/ports.ts';

export class InMemoryTicketStore implements TicketStore {
  readonly tickets = new Map<string, { userId: UserId; expiresAt: Date }>();

  saveTicket(ticketHash: string, userId: UserId, expiresAt: Date): Promise<void> {
    this.tickets.set(ticketHash, { userId, expiresAt });
    return Promise.resolve();
  }

  takeTicket(ticketHash: string, now: Date): Promise<UserId | null> {
    const ticket = this.tickets.get(ticketHash);
    if (!ticket || ticket.expiresAt.getTime() <= now.getTime()) return Promise.resolve(null);
    this.tickets.delete(ticketHash);
    return Promise.resolve(ticket.userId);
  }
}

export class InMemoryConnectionStore implements ConnectionStore {
  readonly connections = new Map<string, LiveConnection>();

  saveConnection(connection: LiveConnection): Promise<void> {
    this.connections.set(connection.connectionId, connection);
    return Promise.resolve();
  }

  findUserOf(connectionId: string): Promise<UserId | null> {
    return Promise.resolve(this.connections.get(connectionId)?.userId ?? null);
  }

  deleteConnection(userId: UserId, connectionId: string): Promise<void> {
    if (this.connections.get(connectionId)?.userId === userId) {
      this.connections.delete(connectionId);
    }
    return Promise.resolve();
  }

  listConnectionIds(userId: UserId, now: Date): Promise<string[]> {
    return Promise.resolve(
      [...this.connections.values()]
        .filter((c) => c.userId === userId && c.expiresAt.getTime() > now.getTime())
        .map((c) => c.connectionId),
    );
  }
}

export class InMemoryInboxStore implements InboxStore {
  readonly entries = new Map<UserId, InboxEntry[]>();

  saveIfNew(userId: UserId, entry: InboxEntry): Promise<boolean> {
    const list = this.entries.get(userId) ?? [];
    if (list.some((e) => e.eventId === entry.eventId)) return Promise.resolve(false);
    this.entries.set(userId, [...list, entry]);
    return Promise.resolve(true);
  }

  list(userId: UserId, query: InboxQuery): Promise<Page<InboxEntry>> {
    const newestFirst = [...(this.entries.get(userId) ?? [])]
      .filter((e) => !query.after || e.eventId > query.after)
      .filter((e) => !query.cursor || e.eventId < query.cursor)
      .sort((a, b) => (a.eventId < b.eventId ? 1 : -1));
    const items = newestFirst.slice(0, query.limit);
    const last = items.at(-1);
    const hasMore = newestFirst.length > items.length;
    return Promise.resolve({ items, nextCursor: hasMore && last ? last.eventId : null });
  }
}

/** Records every push; connections listed in `gone` answer GONE, those in `broken` throw. */
export class FakeLivePusher implements LivePusher {
  readonly sent: { connectionId: string; message: LiveServerMessage }[] = [];
  readonly gone = new Set<string>();
  readonly broken = new Set<string>();
  /** Called before each push, so a test can look at the inbox at that moment (NOT-3). */
  onPush: (connectionId: string) => void = () => undefined;

  push(connectionId: string, message: LiveServerMessage): Promise<PushResult> {
    this.onPush(connectionId);
    if (this.broken.has(connectionId)) return Promise.reject(new Error('throttled'));
    if (this.gone.has(connectionId)) return Promise.resolve('GONE');
    this.sent.push({ connectionId, message });
    return Promise.resolve('SENT');
  }
}
