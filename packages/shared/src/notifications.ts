// Notifications: the notify[] list the core writes on every Event, what the notifier saves in the
// inbox, and the live-connection messages (design §6.10, docs/api/p3-events-notify.md). Owner: P3.
//
// Core decides WHO is told (notify[]); the notifier decides HOW. Messages carry a template key and
// a few safe params; the web app turns them into words from en.json (QUA-4). Params may hold only
// category, rough distance and state, so no address, name or exact point can travel (NOT-7).
import { z } from 'zod';
import { PageQuerySchema, UlidSchema, UserIdSchema } from './common.ts';

/** Every message the app can show. The web app has one en.json entry per template. */
export const NOTIFICATION_TEMPLATES = [
  // Incidents (requirements, "Messages sent")
  'OFFER_NEW',
  'PLACE_ACCEPTED',
  'VOLUNTEER_ON_THE_WAY',
  'VOLUNTEER_CHECK_IN_DUE',
  'SCENE_UPDATE',
  'INCIDENT_REASSIGNED',
  'INCIDENT_ESCALATED',
  'INCIDENT_AWAITING_CONFIRMATION',
  'INCIDENT_RESOLVED',
  'INCIDENT_CANCELLED',
  'WARNING_VERIFIED',
  'WARNING_CLEARED',
  'MANAGER_QUEUE_ITEM',
  // Volunteers (p1-platform-auth.md §6)
  'VOLUNTEER_APPLIED',
  'VOLUNTEER_APPROVED',
  'VOLUNTEER_MADE_TRUSTED',
  'VOLUNTEER_REJECTED',
  'VOLUNTEER_SUSPENDED',
] as const;
export const NotificationTemplateSchema = z.enum(NOTIFICATION_TEMPLATES);
export type NotificationTemplate = z.infer<typeof NotificationTemplateSchema>;

/** UPPER_SNAKE_CASE word: a report category or an incident state. */
const UpperSnakeSchema = z
  .string()
  .regex(/^[A-Z][A-Z0-9_]*$/, 'Expected UPPER_SNAKE_CASE')
  .max(40);

/**
 * The only things a message may say (NOT-7). Strict, so an extra field such as an address or a
 * name is refused when the Event is written, and again by the notifier.
 */
export const NotificationParamsSchema = z
  .object({
    /** Report category, e.g. BLANKETS or FIRE. Narrows to the shared category list once it exists. */
    category: UpperSnakeSchema.optional(),
    /** Rough distance in whole kilometres from the volunteer's duty base, never a point. */
    roughKm: z.number().int().min(0).max(100).optional(),
    /** Incident state after the change, e.g. ASSIGNED. */
    state: UpperSnakeSchema.optional(),
  })
  .strict();
export type NotificationParams = z.infer<typeof NotificationParamsSchema>;

/** One recipient on an Event's notify[] list. */
export const NotifyRecipientSchema = z
  .object({
    userId: UserIdSchema,
    template: NotificationTemplateSchema,
    params: NotificationParamsSchema.default({}),
  })
  .strict();
export type NotifyRecipient = z.infer<typeof NotifyRecipientSchema>;

/** At most this many recipients per Event (an area's managers plus a wave of five offers). */
export const MAX_NOTIFY_RECIPIENTS = 25;

export const NotifyListSchema = z.array(NotifyRecipientSchema).max(MAX_NOTIFY_RECIPIENTS);

/**
 * The fields of an Events-table item that the notifier reads (design §5.1). The core writes more;
 * the rest is ignored here. `pk` is INC#<ulid> or USER#<sub>, `sk` is the event ULID.
 */
export const OutboxEventSchema = z.object({
  pk: z.string().regex(/^(INC|USER)#.+$/, 'Expected INC#<id> or USER#<id>'),
  sk: UlidSchema,
  type: UpperSnakeSchema,
  notify: NotifyListSchema.default([]),
});
export type OutboxEvent = z.infer<typeof OutboxEventSchema>;

/** One message in a user's inbox (NOT-3): GET /inbox items and the live NOTIFICATION payload. */
export interface InboxEntry {
  /** The Event's ULID. Sorts by time; one entry per event per user (NOT-5). */
  eventId: string;
  eventType: string;
  template: NotificationTemplate;
  params: NotificationParams;
  /** The incident the message is about, so the app can open it; null for account messages. */
  incidentId: string | null;
  createdAt: string;
}

/** GET /inbox: newest first; `after` returns only entries newer than that event (NOT-6). */
export const InboxQuerySchema = PageQuerySchema.extend({
  after: UlidSchema.optional(),
}).strict();
export type InboxQuery = z.infer<typeof InboxQuerySchema>;

/** POST /live/ticket response. Use it once, within LIVE_TICKET_TTL_SECONDS. */
export interface LiveTicket {
  ticket: string;
  expiresAt: string;
}

export const LIVE_TICKET_TTL_SECONDS = 60;
/** API Gateway closes a WebSocket after 2 hours whatever happens. */
export const LIVE_CONNECTION_TTL_SECONDS = 2 * 60 * 60;
/** API Gateway closes an idle WebSocket after 10 minutes, so the app pings every 5 (NOT-6). */
export const LIVE_HEARTBEAT_SECONDS = 5 * 60;
/** Reconnect delays: 1, 2, 4 … 60 s (NOT-6). The last one repeats. */
export const LIVE_RECONNECT_DELAYS_SECONDS = [1, 2, 4, 8, 16, 32, 60] as const;

/** Messages the app sends on the live connection. */
export const LiveClientMessageSchema = z.object({ action: z.literal('ping') }).strict();
export type LiveClientMessage = z.infer<typeof LiveClientMessageSchema>;

/** Messages the server pushes on the live connection. */
export type LiveServerMessage =
  { type: 'NOTIFICATION'; entry: InboxEntry } | { type: 'PONG'; at: string };

/** Ticket strings are base64url, 43 characters (32 random bytes). */
export const LiveTicketValueSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Expected a ticket');
