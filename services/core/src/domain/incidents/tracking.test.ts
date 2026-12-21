// Live tracking, the delivery card and masked calls (21 Dec), and delivery partners only
// getting deliveries.
import { FakeCallMasker, type UserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import { getDeliveryContact, placeMaskedCall, type ContactPorts } from './contact.ts';
import { submitReport } from './intake.ts';
import { acceptPlace, startPlace } from './places.ts';
import {
  CENTRE,
  REPORTER_ID,
  addVolunteer,
  createWorld,
  helpReport,
  type World,
} from './test-world.ts';
import { etaMinutes, getLiveTracking, shareLivePosition, type TrackingPorts } from './tracking.ts';

async function report(world: World): Promise<string> {
  const receipt = await submitReport(world.ports, world.user(REPORTER_ID), helpReport(), world.now);
  await world.advance(0);
  return receipt.incident.incidentId;
}

const tracking = (world: World): TrackingPorts => ({
  incidents: world.incidents,
  locations: world.incidents,
  accessLog: world.incidents,
  live: world.incidents,
});

function contact(world: World, calls = new FakeCallMasker()): ContactPorts {
  const phones: Record<string, string> = { [REPORTER_ID]: '+919800000001' };
  return {
    incidents: world.incidents,
    users: world.users,
    calls,
    phones: {
      phoneOf: (userId) => Promise.resolve(phones[userId] ?? `+9198000${userId.slice(-5)}`),
    },
  };
}

const stranger = (world: World): UserRecord => ({ ...world.user(REPORTER_ID), userId: 'someone' });

describe('live tracking (21 Dec)', () => {
  it('after pick-up the reporter sees the partner move, with the time left', async () => {
    const world = createWorld();
    const partner = addVolunteer(world, 1, 2);
    const id = await report(world);
    const ports = tracking(world);
    const here = { lat: CENTRE.lat + 2 / 111.2, lng: CENTRE.lng };

    // Not picked up yet: nothing to share.
    await expect(
      shareLivePosition(ports, world.user(partner), id, { point: here }, world.now),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' });

    await acceptPlace(world.ports, world.user(partner), id, {}, world.now);
    await startPlace(world.ports, world.user(partner), id, { etaMinutes: 15 }, world.now);
    await shareLivePosition(ports, world.user(partner), id, { point: here }, world.now);

    const seen = await getLiveTracking(ports, world.user(REPORTER_ID), id, world.now);
    expect(seen.partner.point).toEqual({ lat: Number(here.lat.toFixed(4)), lng: here.lng });
    expect(seen.destination).not.toBeNull(); // the reporter's own spot
    expect(seen.distanceM).toBeGreaterThan(1500);
    expect(seen.etaMinutes).toBe(etaMinutes(seen.distanceM ?? 0));
    expect(seen.pickedAt).toBe(world.now.toISOString());

    // The partner sees their own tracking, but not the destination (that's /location's job).
    const own = await getLiveTracking(ports, world.user(partner), id, world.now);
    expect(own.destination).toBeNull();
    // Anyone else: not found.
    await expect(getLiveTracking(ports, stranger(world), id, world.now)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('a position older than 5 minutes is not shown', async () => {
    const world = createWorld();
    const partner = addVolunteer(world, 1, 2);
    const id = await report(world);
    const ports = tracking(world);
    await acceptPlace(world.ports, world.user(partner), id, {}, world.now);
    await shareLivePosition(ports, world.user(partner), id, { point: CENTRE }, world.now);
    const later = new Date(world.now.getTime() + 6 * 60_000);
    const seen = await getLiveTracking(ports, world.user(REPORTER_ID), id, later);
    expect(seen.partner.point).toBeNull();
  });

  it('time left: about 3 minutes per km at city speed, never under 1', () => {
    expect(etaMinutes(0)).toBe(1);
    expect(etaMinutes(5000)).toBe(20); // 6.5 km by road at 20 km/h
  });
});

describe('delivery card and masked calls (21 Dec)', () => {
  it('both sides see names, the order and one masked number; a call rings both real phones', async () => {
    const world = createWorld();
    const partner = addVolunteer(world, 1, 2);
    const id = await report(world);
    const calls = new FakeCallMasker('08047112233');
    const ports = contact(world, calls);
    await acceptPlace(world.ports, world.user(partner), id, {}, world.now);

    const card = await getDeliveryContact(ports, world.user(REPORTER_ID), id);
    expect(card).toMatchObject({
      partner: { displayName: 'Volunteer 1' },
      order: { category: 'BLANKETS' },
      callNumber: '08047112233',
      canCall: true,
    });
    expect(JSON.stringify(card)).not.toContain('+91'); // no real number ever leaves

    await placeMaskedCall(ports, world.user(REPORTER_ID), id);
    await placeMaskedCall(ports, world.user(partner), id);
    expect(calls.calls[0]?.from).toBe('+919800000001');
    expect(calls.calls[1]?.to).toBe('+919800000001');

    await expect(placeMaskedCall(ports, stranger(world), id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('until Exotel keys are added, calling says it is not set up', async () => {
    const world = createWorld();
    const partner = addVolunteer(world, 1, 2);
    const id = await report(world);
    const ports = contact(world, new FakeCallMasker(null));
    await acceptPlace(world.ports, world.user(partner), id, {}, world.now);
    const card = await getDeliveryContact(ports, world.user(REPORTER_ID), id);
    expect(card).toMatchObject({ callNumber: null, canCall: false });
    await expect(placeMaskedCall(ports, world.user(REPORTER_ID), id)).rejects.toMatchObject({
      code: 'CALLING_NOT_SET_UP',
    });
  });
});

describe('delivery partners (21 Dec)', () => {
  it('only volunteers a manager made delivery partners are offered deliveries', async () => {
    const world = createWorld();
    const partner = addVolunteer(world, 1, 1);
    addVolunteer(world, 2, 1, { deliveryPartner: false });
    const id = await report(world);
    const aggregate = await world.incidents.get(id);
    expect(aggregate?.offers.map((offer) => offer.userId)).toEqual([partner]);
  });
});
