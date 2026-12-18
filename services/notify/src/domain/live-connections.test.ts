import { isDomainError } from '@frostlink/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryConnectionStore, InMemoryTicketStore } from '../adapters/in-memory.ts';
import { closeConnection, hashTicket, issueTicket, openConnection } from './live-connections.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const USER_ID = 'b1839daa-9071-7084-f272-a35caef94a02';

async function expectRefused(promise: Promise<unknown>): Promise<void> {
  const error: unknown = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(isDomainError(error) && error.code).toBe('UNAUTHENTICATED');
}

describe('live connection tickets', () => {
  let tickets: InMemoryTicketStore;
  let connections: InMemoryConnectionStore;

  beforeEach(() => {
    tickets = new InMemoryTicketStore();
    connections = new InMemoryConnectionStore();
  });

  it('issues a 43-character ticket that expires in 60 seconds, stored only as a hash', async () => {
    const live = await issueTicket(tickets, USER_ID, NOW);
    expect(live.ticket).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(live.expiresAt).toBe('2026-12-19T10:01:00.000Z');
    expect(tickets.tickets.has(live.ticket)).toBe(false);
    expect(tickets.tickets.has(hashTicket(live.ticket))).toBe(true);
  });

  it('opens a connection for the ticket owner', async () => {
    const { ticket } = await issueTicket(tickets, USER_ID, NOW);
    const userId = await openConnection(
      { tickets, connections },
      { ticket, connectionId: 'c1' },
      NOW,
    );
    expect(userId).toBe(USER_ID);
    expect(await connections.listConnectionIds(USER_ID, NOW)).toEqual(['c1']);
  });

  it('refuses a ticket used twice', async () => {
    const { ticket } = await issueTicket(tickets, USER_ID, NOW);
    await openConnection({ tickets, connections }, { ticket, connectionId: 'c1' }, NOW);
    await expectRefused(
      openConnection({ tickets, connections }, { ticket, connectionId: 'c2' }, NOW),
    );
  });

  it('refuses an expired ticket', async () => {
    const { ticket } = await issueTicket(tickets, USER_ID, NOW);
    const late = new Date(NOW.getTime() + 61_000);
    await expectRefused(
      openConnection({ tickets, connections }, { ticket, connectionId: 'c1' }, late),
    );
  });

  it('refuses a missing or malformed ticket', async () => {
    for (const ticket of [undefined, '', 'not-a-ticket']) {
      await expectRefused(
        openConnection({ tickets, connections }, { ticket, connectionId: 'c1' }, NOW),
      );
    }
  });

  it('forgets a closed connection, and ignores an unknown one', async () => {
    const { ticket } = await issueTicket(tickets, USER_ID, NOW);
    await openConnection({ tickets, connections }, { ticket, connectionId: 'c1' }, NOW);
    await closeConnection(connections, 'c1');
    await closeConnection(connections, 'never-seen');
    expect(await connections.listConnectionIds(USER_ID, NOW)).toEqual([]);
  });
});
