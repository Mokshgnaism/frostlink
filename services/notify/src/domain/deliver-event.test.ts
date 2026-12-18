import { beforeEach, describe, expect, it } from 'vitest';
import {
  FakeLivePusher,
  InMemoryConnectionStore,
  InMemoryInboxStore,
} from '../adapters/in-memory.ts';
import { deliverEvent, ulidTime, type DeliveryPorts } from './deliver-event.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const LATER = new Date('2026-12-19T12:30:00Z');
const VOLUNTEER = 'b1839daa-9071-7084-f272-a35caef94a02';
const REPORTER = '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13';
const INCIDENT_ID = '01JFQ7X3K9M2V8R6T4N0B5C1DE';
const EVENT_ID = '01JFR0000000000000000000AA';

function offerEvent(notify: unknown[] = []): Record<string, unknown> {
  return {
    pk: `INC#${INCIDENT_ID}`,
    sk: EVENT_ID,
    type: 'OFFERS_SENT',
    from: 'OPEN',
    to: 'OPEN',
    notify,
  };
}

const offerTo = (userId: string) => ({
  userId,
  template: 'OFFER_NEW',
  params: { category: 'BLANKETS', roughKm: 2 },
});

describe('deliverEvent', () => {
  let inbox: InMemoryInboxStore;
  let connections: InMemoryConnectionStore;
  let pusher: FakeLivePusher;
  let ports: DeliveryPorts;

  beforeEach(async () => {
    inbox = new InMemoryInboxStore();
    connections = new InMemoryConnectionStore();
    pusher = new FakeLivePusher();
    ports = { inbox, connections, pusher };
    await connections.saveConnection({
      userId: VOLUNTEER,
      connectionId: 'conn-phone',
      openedAt: NOW,
      expiresAt: new Date(NOW.getTime() + 2 * 3600 * 1000),
    });
  });

  it('NOT-2: pushes the message to an open connection', async () => {
    const report = await deliverEvent(ports, offerEvent([offerTo(VOLUNTEER)]), NOW);
    expect(report).toMatchObject({ saved: 1, pushed: 1 });
    expect(pusher.sent[0]?.message).toMatchObject({
      type: 'NOTIFICATION',
      entry: { eventId: EVENT_ID, template: 'OFFER_NEW', incidentId: INCIDENT_ID },
    });
  });

  it('NOT-3: the inbox entry exists before the push is tried', async () => {
    let inboxAtPush = 0;
    pusher.onPush = () => {
      inboxAtPush = inbox.entries.get(VOLUNTEER)?.length ?? 0;
    };
    await deliverEvent(ports, offerEvent([offerTo(VOLUNTEER)]), NOW);
    expect(inboxAtPush).toBe(1);
  });

  it('NOT-3: a user with no open app still gets the inbox entry', async () => {
    const report = await deliverEvent(ports, offerEvent([offerTo(REPORTER)]), NOW);
    expect(report).toMatchObject({ saved: 1, pushed: 0 });
    expect(inbox.entries.get(REPORTER)).toHaveLength(1);
  });

  it('NOT-4: a closed connection is removed, not retried, and causes no error', async () => {
    pusher.gone.add('conn-phone');
    const report = await deliverEvent(ports, offerEvent([offerTo(VOLUNTEER)]), NOW);
    expect(report).toMatchObject({ saved: 1, gone: 1, pushed: 0 });
    expect(connections.connections.has('conn-phone')).toBe(false);
  });

  it('NOT-4: a failed push is not retried and does not fail the delivery', async () => {
    pusher.broken.add('conn-phone');
    const report = await deliverEvent(ports, offerEvent([offerTo(VOLUNTEER)]), NOW);
    expect(report).toMatchObject({ saved: 1, pushFailed: 1 });
    expect(pusher.sent).toHaveLength(0);
  });

  it('NOT-5: replaying an event creates no second inbox entry and no second push', async () => {
    const event = offerEvent([offerTo(VOLUNTEER)]);
    await deliverEvent(ports, event, NOW);
    const replay = await deliverEvent(ports, event, NOW);
    expect(replay).toMatchObject({ saved: 0, duplicates: 1, pushed: 0 });
    expect(inbox.entries.get(VOLUNTEER)).toHaveLength(1);
    expect(pusher.sent).toHaveLength(1);
  });

  it('NOT-7: drops a recipient whose params carry private data, delivers the rest', async () => {
    const leaky = { ...offerTo(REPORTER), params: { category: 'BLANKETS', address: 'Hostel 4' } };
    const report = await deliverEvent(ports, offerEvent([leaky, offerTo(VOLUNTEER)]), NOW);
    expect(report).toMatchObject({ dropped: 1, saved: 1 });
    expect(inbox.entries.get(REPORTER)).toBeUndefined();
  });

  it('skips a malformed Event without throwing', async () => {
    const report = await deliverEvent(ports, { pk: 'nonsense' }, NOW);
    expect(report.isMalformed).toBe(true);
  });

  it('does not push to an expired connection', async () => {
    const report = await deliverEvent(ports, offerEvent([offerTo(VOLUNTEER)]), LATER);
    expect(report).toMatchObject({ saved: 1, pushed: 0 });
  });

  it('marks account events with no incident', async () => {
    const event = {
      pk: `USER#${VOLUNTEER}`,
      sk: EVENT_ID,
      type: 'VOLUNTEER_APPROVED',
      notify: [{ userId: VOLUNTEER, template: 'VOLUNTEER_APPROVED' }],
    };
    await deliverEvent(ports, event, NOW);
    expect(inbox.entries.get(VOLUNTEER)?.[0]?.incidentId).toBeNull();
  });
});

describe('ulidTime', () => {
  it('reads the time from a ULID', () => {
    expect(ulidTime('01ARZ3NDEKTSV4RRFFQ69G5FAV').toISOString()).toBe('2016-07-30T23:54:10.259Z');
  });
});
