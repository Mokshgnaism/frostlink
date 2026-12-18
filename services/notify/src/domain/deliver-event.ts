// The notifier's one job: for each recipient of an Event, save to the inbox, then push once
// (design §6.10, NOT-3 … NOT-7). Owner: P3.
import {
  NotifyRecipientSchema,
  OutboxEventSchema,
  type InboxEntry,
  type NotifyRecipient,
  type OutboxEvent,
} from '@frostlink/shared';
import type { ConnectionStore, InboxStore, LivePusher } from './ports.ts';

export interface DeliveryPorts {
  inbox: InboxStore;
  connections: ConnectionStore;
  pusher: LivePusher;
}

/** What happened to one Event; the handler logs it. Holds counts only, never params (NOT-7). */
export interface DeliveryReport {
  eventId: string | null;
  /** The Event itself was malformed, so nothing was delivered. */
  isMalformed: boolean;
  /** Recipients refused by the shared schema, e.g. params carrying an address (NOT-7). */
  dropped: number;
  saved: number;
  /** Already in the inbox from an earlier delivery of the same event (NOT-5). */
  duplicates: number;
  pushed: number;
  /** Connections that had closed; they were removed (NOT-4). */
  gone: number;
  /** Pushes that failed for another reason; not retried (NOT-4). */
  pushFailed: number;
}

const OutboxEventHeaderSchema = OutboxEventSchema.omit({ notify: true });

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** The time a ULID was created: its first 10 characters are milliseconds since 1970. */
export function ulidTime(ulid: string): Date {
  let ms = 0;
  for (const char of ulid.slice(0, 10)) ms = ms * 32 + CROCKFORD.indexOf(char);
  return new Date(ms);
}

function incidentIdOf(event: Pick<OutboxEvent, 'pk'>): string | null {
  return event.pk.startsWith('INC#') ? event.pk.slice('INC#'.length) : null;
}

function emptyReport(eventId: string | null): DeliveryReport {
  return {
    eventId,
    isMalformed: false,
    dropped: 0,
    saved: 0,
    duplicates: 0,
    pushed: 0,
    gone: 0,
    pushFailed: 0,
  };
}

async function pushToAllConnections(
  ports: DeliveryPorts,
  recipient: NotifyRecipient,
  entry: InboxEntry,
  now: Date,
  report: DeliveryReport,
): Promise<void> {
  const connectionIds = await ports.connections.listConnectionIds(recipient.userId, now);
  for (const connectionId of connectionIds) {
    try {
      const result = await ports.pusher.push(connectionId, { type: 'NOTIFICATION', entry });
      if (result === 'GONE') {
        report.gone += 1;
        await ports.connections.deleteConnection(recipient.userId, connectionId);
      } else {
        report.pushed += 1;
      }
    } catch {
      // Best effort: the message is already in the inbox, and the app fetches it on reconnect.
      report.pushFailed += 1;
    }
  }
}

/**
 * Delivers one Events-table item. Safe to run again with the same item: entries already in the
 * inbox are neither saved nor pushed a second time (NOT-5). Inbox write errors are thrown, so the
 * queue retries the message; push errors are not (NOT-4).
 */
export async function deliverEvent(
  ports: DeliveryPorts,
  item: unknown,
  now: Date,
): Promise<DeliveryReport> {
  const header = OutboxEventHeaderSchema.safeParse(item);
  if (!header.success) return { ...emptyReport(null), isMalformed: true };

  const event = header.data;
  const report = emptyReport(event.sk);
  const rawNotify = (item as { notify?: unknown }).notify;
  const recipients = Array.isArray(rawNotify) ? (rawNotify as unknown[]) : [];

  for (const raw of recipients) {
    // Checked again here, not only when the Event was written (NOT-7).
    const parsed = NotifyRecipientSchema.safeParse(raw);
    if (!parsed.success) {
      report.dropped += 1;
      continue;
    }
    const recipient = parsed.data;
    const entry: InboxEntry = {
      eventId: event.sk,
      eventType: event.type,
      template: recipient.template,
      params: recipient.params,
      incidentId: incidentIdOf(event),
      createdAt: ulidTime(event.sk).toISOString(),
    };

    // Inbox first, push second (NOT-3). A repeat of the event saves and pushes nothing (NOT-5).
    const isNew = await ports.inbox.saveIfNew(recipient.userId, entry);
    if (!isNew) {
      report.duplicates += 1;
      continue;
    }
    report.saved += 1;
    await pushToAllConnections(ports, recipient, entry, now, report);
  }
  return report;
}
