// Reading the inbox (GET /inbox): the app calls it once when it opens or reconnects (NOT-3, NOT-6).
// Owner: P3.
import {
  DomainError,
  UlidSchema,
  type InboxEntry,
  type InboxQuery,
  type Page,
  type UserId,
} from '@frostlink/shared';
import type { InboxStore } from './ports.ts';

/** The caller's own messages, newest first. The cursor is the last event ID of the previous page. */
export async function listInbox(
  inbox: InboxStore,
  userId: UserId,
  query: InboxQuery,
): Promise<Page<InboxEntry>> {
  if (query.cursor !== undefined && !UlidSchema.safeParse(query.cursor).success) {
    throw new DomainError('VALIDATION_FAILED', 'Unknown cursor', { field: 'query.cursor' });
  }
  return inbox.list(userId, query);
}
