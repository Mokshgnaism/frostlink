import { describe, expect, it } from 'vitest';
import { readOutboxItem } from './outbox-message.ts';

describe('readOutboxItem', () => {
  it('unmarshals the Events item from the EventBridge envelope, notify[] included', () => {
    const body = JSON.stringify({
      source: 'frostlink.core',
      'detail-type': 'Event',
      detail: {
        eventName: 'INSERT',
        dynamodb: {
          NewImage: {
            pk: { S: 'INC#01JFQ7X3K9M2V8R6T4N0B5C1DE' },
            sk: { S: '01JFR0000000000000000000AA' },
            type: { S: 'OFFERS_SENT' },
            notify: {
              L: [
                {
                  M: {
                    userId: { S: 'b1839daa-9071-7084-f272-a35caef94a02' },
                    template: { S: 'OFFER_NEW' },
                    params: { M: { roughKm: { N: '2' } } },
                  },
                },
              ],
            },
          },
        },
      },
    });
    expect(readOutboxItem(body)).toEqual({
      pk: 'INC#01JFQ7X3K9M2V8R6T4N0B5C1DE',
      sk: '01JFR0000000000000000000AA',
      type: 'OFFERS_SENT',
      notify: [
        {
          userId: 'b1839daa-9071-7084-f272-a35caef94a02',
          template: 'OFFER_NEW',
          params: { roughKm: 2 },
        },
      ],
    });
  });

  it('returns null for a body that is not an Events record', () => {
    expect(readOutboxItem('not json')).toBeNull();
    expect(readOutboxItem(JSON.stringify({ detail: {} }))).toBeNull();
  });
});
