import type { InboxEntry } from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { InMemoryInboxStore } from '../adapters/in-memory.ts';
import { listInbox } from './inbox.ts';

const USER_ID = 'b1839daa-9071-7084-f272-a35caef94a02';
const IDS = [
  '01JFR0000000000000000000A1',
  '01JFR0000000000000000000A2',
  '01JFR0000000000000000000A3',
] as const;

function entry(eventId: string): InboxEntry {
  return {
    eventId,
    eventType: 'OFFERS_SENT',
    template: 'OFFER_NEW',
    params: {},
    incidentId: null,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
}

async function inboxWithThree(): Promise<InMemoryInboxStore> {
  const inbox = new InMemoryInboxStore();
  for (const id of IDS) await inbox.saveIfNew(USER_ID, entry(id));
  return inbox;
}

describe('listInbox', () => {
  it('lists newest first, in pages', async () => {
    const inbox = await inboxWithThree();
    const first = await listInbox(inbox, USER_ID, { limit: 2 });
    expect(first.items.map((e) => e.eventId)).toEqual([IDS[2], IDS[1]]);
    expect(first.nextCursor).toBe(IDS[1]);
    const second = await listInbox(inbox, USER_ID, { limit: 2, cursor: IDS[1] });
    expect(second.items.map((e) => e.eventId)).toEqual([IDS[0]]);
    expect(second.nextCursor).toBeNull();
  });

  it('NOT-6: after= returns only the messages missed since that event', async () => {
    const inbox = await inboxWithThree();
    const missed = await listInbox(inbox, USER_ID, { limit: 20, after: IDS[0] });
    expect(missed.items.map((e) => e.eventId)).toEqual([IDS[2], IDS[1]]);
  });

  it('refuses a cursor that is not an event ID', async () => {
    const inbox = await inboxWithThree();
    await expect(
      listInbox(inbox, USER_ID, { limit: 20, cursor: 'eyJwayI6IlVTRVIjeCJ9' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});
