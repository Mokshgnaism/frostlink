import { describe, expect, it } from 'vitest';
import { InboxQuerySchema, NotifyRecipientSchema, OutboxEventSchema } from './notifications.ts';

const USER_ID = 'b1839daa-9071-7084-f272-a35caef94a02'; // a real-shaped Cognito sub
const EVENT_ID = '01JFQ7X3K9M2V8R6T4N0B5C1DE';

describe('NotifyRecipientSchema', () => {
  it('accepts category, rough distance and state', () => {
    const recipient = NotifyRecipientSchema.parse({
      userId: USER_ID,
      template: 'OFFER_NEW',
      params: { category: 'BLANKETS', roughKm: 2, state: 'OPEN' },
    });
    expect(recipient.params.roughKm).toBe(2);
  });

  it('defaults params to an empty object', () => {
    const recipient = NotifyRecipientSchema.parse({
      userId: USER_ID,
      template: 'VOLUNTEER_APPROVED',
    });
    expect(recipient.params).toEqual({});
  });

  it('NOT-7: refuses an address, a name or a point in params', () => {
    for (const extra of [{ address: 'Hostel 4' }, { name: 'Ravi' }, { lat: 23.81, lng: 86.44 }]) {
      const result = NotifyRecipientSchema.safeParse({
        userId: USER_ID,
        template: 'OFFER_NEW',
        params: { category: 'BLANKETS', ...extra },
      });
      expect(result.success).toBe(false);
    }
  });

  it('NOT-7: refuses a fractional distance, which could narrow down a point', () => {
    const result = NotifyRecipientSchema.safeParse({
      userId: USER_ID,
      template: 'OFFER_NEW',
      params: { roughKm: 1.237 },
    });
    expect(result.success).toBe(false);
  });

  it('refuses an unknown template', () => {
    const result = NotifyRecipientSchema.safeParse({ userId: USER_ID, template: 'HELLO' });
    expect(result.success).toBe(false);
  });
});

describe('OutboxEventSchema', () => {
  it('reads an incident event and ignores fields it does not need', () => {
    const event = OutboxEventSchema.parse({
      pk: `INC#${EVENT_ID}`,
      sk: EVENT_ID,
      type: 'PLACE_TIMED_OUT',
      from: 'ASSIGNED',
      to: 'OPEN',
      notify: [{ userId: USER_ID, template: 'INCIDENT_REASSIGNED', params: { state: 'OPEN' } }],
    });
    expect(event.notify).toHaveLength(1);
  });

  it('treats a missing notify list as empty', () => {
    const event = OutboxEventSchema.parse({ pk: `USER#${USER_ID}`, sk: EVENT_ID, type: 'X' });
    expect(event.notify).toEqual([]);
  });
});

describe('InboxQuerySchema', () => {
  it('takes after, limit and cursor', () => {
    const query = InboxQuerySchema.parse({ after: EVENT_ID, limit: '5' });
    expect(query).toEqual({ after: EVENT_ID, limit: 5 });
  });

  it('refuses an after that is not a ULID', () => {
    expect(InboxQuerySchema.safeParse({ after: 'yesterday' }).success).toBe(false);
  });
});
