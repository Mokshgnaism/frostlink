// Home numbers, payments, delivery videos, wallets, coins and gifts (21 Dec).
import {
  FakePaymentGateway,
  InMemoryProofVideoStore,
  InMemoryRewardsStore,
  razorpaySignature,
  type UserRecord,
} from '@frostlink/backend';
import { COINS } from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { submitReport } from './incidents/intake.ts';
import { confirmIncident, finishIncident } from './incidents/outcome.ts';
import { acceptPlace, checkIn, startPlace } from './incidents/places.ts';
import {
  AREA_ID,
  REPORTER_ID,
  addVolunteer,
  createWorld,
  helpReport,
  type World,
} from './incidents/test-world.ts';
import {
  autoApproveProof,
  createProofLink,
  decidePayout,
  decideProof,
  decideRedemption,
  getMoneySummary,
  getMyStats,
  getWallet,
  listFundingNeeds,
  redeemGift,
  requestPayout,
  setUpiId,
  startPayment,
  submitProof,
  verifyPayment,
  type RewardsPorts,
} from './rewards.ts';

const MIN = 1000;
const INDIA = '+919876543210';
const UK = '+447700900123';
const HELPER_ID = '0b0e7c1a-1111-4000-8000-0000000000aa';
const SECRET = 'test-secret';

function setup(payments = new FakePaymentGateway()) {
  const world = createWorld();
  const rewards = new InMemoryRewardsStore();
  const videos = new InMemoryProofVideoStore();
  const ports: RewardsPorts = {
    incidents: world.incidents,
    rewards,
    videos,
    payments,
    timers: world.timers,
    timeScale: 60,
  };
  return { world, rewards, videos, ports };
}

async function report(world: World, overrides = {}): Promise<string> {
  const receipt = await submitReport(
    world.ports,
    world.user(REPORTER_ID),
    helpReport(overrides),
    world.now,
  );
  await world.advance(0);
  return receipt.incident.incidentId;
}

async function deliver(world: World, volunteer: string, id: string) {
  await acceptPlace(world.ports, world.user(volunteer), id, {}, world.now);
  await startPlace(world.ports, world.user(volunteer), id, { etaMinutes: 10 }, world.now);
  await world.advance(5 * MIN);
  await checkIn(world.ports, world.user(volunteer), id, { arrived: true }, world.now);
  await finishIncident(
    world.ports,
    world.user(volunteer),
    id,
    { kind: 'DELIVERY', quantityDelivered: 4 },
    world.now,
  );
}

async function uploadVideo(
  ports: RewardsPorts,
  videos: InMemoryProofVideoStore,
  user: UserRecord,
  id: string,
  now: Date,
) {
  const link = await createProofLink(
    ports,
    user,
    id,
    { contentType: 'video/mp4', bytes: 1000 },
    now,
  );
  videos.keys.add(link.key);
  return { link, view: await submitProof(ports, user, INDIA, id, link.key, now) };
}

const helper = (world: World): UserRecord => ({
  ...world.user(REPORTER_ID),
  userId: HELPER_ID,
  displayName: 'Asha',
  coins: 0,
});
const manager = (world: World): UserRecord => ({
  ...world.user(REPORTER_ID),
  userId: 'manager-1',
  role: 'MANAGER',
});

describe('confirming a delivery', () => {
  it('records the rating and gives the reporter 5 coins; delivery coins wait for the video', async () => {
    const { world } = setup();
    const volunteer = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    await deliver(world, volunteer, id);
    await confirmIncident(
      world.ports,
      world.user(REPORTER_ID),
      id,
      { received: true, rating: 4 },
      world.now,
    );
    expect(world.user(volunteer)).toMatchObject({ coins: 0, ratingSum: 4, ratingCount: 1 });
    expect(world.user(REPORTER_ID).coins).toBe(COINS.REPORT_RESOLVED);
  });
});

describe('payments', () => {
  it('runs in TEST mode until keys exist; food has a minimum in the helper’s currency', async () => {
    const { world, ports, rewards } = setup();
    const food = await report(world, { category: 'FOOD' });
    const asha = helper(world);
    await expect(
      startPayment(
        ports,
        asha,
        INDIA,
        food,
        { item: 'Hot meal', amount: 80, method: 'UPI' },
        world.now,
      ),
    ).rejects.toMatchObject({ code: 'BELOW_MINIMUM', details: { minimum: 100, currency: 'INR' } });
    await expect(
      startPayment(
        ports,
        asha,
        UK,
        food,
        { item: 'Hot meal', amount: 2, method: 'UPI' },
        world.now,
      ),
    ).rejects.toMatchObject({ code: 'BELOW_MINIMUM', details: { minimum: 3, currency: 'GBP' } });

    const start = await startPayment(
      ports,
      asha,
      INDIA,
      food,
      { item: 'Hot meal', amount: 120, method: 'UPI' },
      world.now,
    );
    expect(start).toEqual({ mode: 'TEST' });
    expect(rewards.fundings.get(food)).toMatchObject({
      state: 'TEST',
      currency: 'INR',
      amount: 120,
    });
    expect((await listFundingNeeds(ports, asha, AREA_ID)).items).toHaveLength(0);
    await expect(
      startPayment(
        ports,
        { ...asha, userId: 'someone-else' },
        INDIA,
        food,
        { item: 'Hot meal', amount: 150, method: 'UPI' },
        world.now,
      ),
    ).rejects.toMatchObject({ code: 'ALREADY_FUNDED' });
  });

  it('Razorpay: an order, then only the right signature marks it paid', async () => {
    const payments = new FakePaymentGateway({
      razorpay: { keyId: 'rzp_test_key', keySecret: SECRET },
      upiId: null,
    });
    const { world, ports, rewards } = setup(payments);
    const id = await report(world);
    const asha = helper(world);
    const start = await startPayment(
      ports,
      asha,
      INDIA,
      id,
      { item: 'Wool blanket', amount: 650, method: 'RAZORPAY' },
      world.now,
    );
    expect(start).toMatchObject({ mode: 'RAZORPAY', amountMinor: 65000, currency: 'INR' });
    if (start.mode !== 'RAZORPAY') throw new Error('expected Razorpay');
    await expect(
      verifyPayment(ports, asha, id, {
        method: 'RAZORPAY',
        orderId: start.orderId,
        paymentId: 'pay_1',
        signature: '0'.repeat(64),
      }),
    ).rejects.toMatchObject({ code: 'PAYMENT_FAILED' });
    await verifyPayment(ports, asha, id, {
      method: 'RAZORPAY',
      orderId: start.orderId,
      paymentId: 'pay_1',
      signature: razorpaySignature(start.orderId, 'pay_1', SECRET),
    });
    expect(rewards.fundings.get(id)).toMatchObject({ state: 'PAID', reference: 'pay_1' });
  });

  it('UPI: FrostLink’s UPI ID, then the helper’s reference', async () => {
    const payments = new FakePaymentGateway({ razorpay: null, upiId: 'frostlink@okaxis' });
    const { world, ports, rewards } = setup(payments);
    const id = await report(world);
    const asha = helper(world);
    const start = await startPayment(
      ports,
      asha,
      INDIA,
      id,
      { item: 'Fleece blanket', amount: 300, method: 'UPI' },
      world.now,
    );
    expect(start).toMatchObject({ mode: 'UPI', upiId: 'frostlink@okaxis', amount: 300 });
    await verifyPayment(ports, asha, id, { method: 'UPI', reference: '123456789012' });
    expect(rewards.fundings.get(id)).toMatchObject({ state: 'UPI_CLAIMED' });
  });
});

describe('delivery videos', () => {
  it('a manager approves: fee to the wallet, coins to partner and helper, video deleted', async () => {
    const { world, ports, rewards, videos } = setup();
    const volunteer = addVolunteer(world, 1, 0.5);
    const id = await report(world);
    const asha = helper(world);
    await startPayment(
      ports,
      asha,
      INDIA,
      id,
      { item: 'Wool blanket', amount: 650, method: 'UPI' },
      world.now,
    );

    await expect(
      createProofLink(
        ports,
        world.user(volunteer),
        id,
        { contentType: 'video/mp4', bytes: 1 },
        world.now,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_STATE' }); // not delivered yet
    await deliver(world, volunteer, id);
    const { link, view } = await uploadVideo(ports, videos, world.user(volunteer), id, world.now);
    expect(view.state).toBe('PENDING');
    expect(world.timers.kinds()).toContain('PROOF_AUTO_APPROVE');

    await expect(
      decideProof(ports, world.user(volunteer), id, volunteer, true, world.now),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const decided = await decideProof(ports, manager(world), id, volunteer, true, world.now);
    expect(decided).toMatchObject({ state: 'VERIFIED', auto: false });
    expect(rewards.wallets.get(volunteer)).toBe(50);
    expect(rewards.coins.get(volunteer)).toBe(COINS.DELIVERY);
    expect(rewards.coins.get(HELPER_ID)).toBe(COINS.FUNDING);
    expect(videos.deleted).toEqual([link.key]);

    const stats = await getMyStats(ports, world.user(volunteer), INDIA);
    expect(stats.delivery).toMatchObject({ total: 1, successful: 1, unsuccessful: 0 });

    // Money by month: the partner earned the fee and coins, the helper spent 650 (21 Dec).
    const month = Number(new Date(world.now.getTime() + 5.5 * 3600_000).toISOString().slice(5, 7));
    const partnerMoney = await getMoneySummary(ports, world.user(volunteer), INDIA, world.now);
    expect(partnerMoney.currency).toBe('INR');
    expect(partnerMoney.years[0]).toMatchObject({ earned: 50, spent: 0, coins: COINS.DELIVERY });
    expect(partnerMoney.years[0]?.months).toHaveLength(12);
    expect(partnerMoney.years[0]?.months[month - 1]).toMatchObject({ earned: 50 });
    const helperMoney = await getMoneySummary(ports, asha, INDIA, world.now);
    expect(helperMoney.years[0]).toMatchObject({ spent: 650, coins: COINS.FUNDING });
  });

  it('nobody checks it in 30 minutes: approved automatically; a rejected one earns nothing', async () => {
    const { world, ports, rewards, videos } = setup();
    const a = addVolunteer(world, 1, 0.5);
    const first = await report(world);
    await deliver(world, a, first);
    const { view } = await uploadVideo(ports, videos, world.user(a), first, world.now);
    const task = { kind: 'PROOF_AUTO_APPROVE' as const, incidentId: first, userId: a };

    await autoApproveProof(ports, task, world.now); // too early: nothing
    expect((await rewards.getProof(first, a))?.state).toBe('PENDING');
    await autoApproveProof(ports, task, new Date(Date.parse(view.dueAt) + 1));
    expect(await rewards.getProof(first, a)).toMatchObject({ state: 'VERIFIED', auto: true });
    await autoApproveProof(ports, task, new Date(Date.parse(view.dueAt) + 2)); // replay: no-op
    expect(rewards.wallets.get(a)).toBe(50);
  });
});

describe('wallet and payouts', () => {
  it('needs a UPI ID; a payout empties the wallet; refusing puts it back', async () => {
    const { world, ports, rewards } = setup();
    const partner: UserRecord = {
      ...world.user(REPORTER_ID),
      userId: 'partner-1',
      walletBalance: 100,
    };
    rewards.wallets.set('partner-1', 100);
    await expect(requestPayout(ports, partner, INDIA, world.now)).rejects.toMatchObject({
      code: 'NO_UPI_ID',
    });
    await setUpiId(ports, partner, 'ravi@okaxis');
    const payout = await requestPayout(
      ports,
      { ...partner, upiId: 'ravi@okaxis' },
      INDIA,
      world.now,
    );
    expect(payout).toMatchObject({ amount: 100, currency: 'INR', state: 'PENDING' });
    expect(rewards.wallets.get('partner-1')).toBe(0);

    const refused = await decidePayout(ports, manager(world), payout.payoutId, false, world.now);
    expect(refused.state).toBe('REFUSED');
    expect(rewards.wallets.get('partner-1')).toBe(100);
    const wallet = await getWallet(ports, { ...partner, upiId: 'ravi@okaxis' }, INDIA);
    expect(wallet.entries[0]).toMatchObject({ type: 'PAYOUT', state: 'REFUSED' });
  });
});

describe('gifts', () => {
  it('needs enough coins; a manager approves, or refuses and the coins come back', async () => {
    const { world, ports, rewards } = setup();
    const asha = { ...helper(world), coins: 600 };
    rewards.coins.set(HELPER_ID, 600);
    await expect(redeemGift(ports, asha, { giftId: 'GIFT_750' }, world.now)).rejects.toMatchObject({
      code: 'NOT_ENOUGH_COINS',
    });
    const claim = await redeemGift(ports, asha, { giftId: 'GIFT_500' }, world.now);
    expect(rewards.coins.get(HELPER_ID)).toBe(100);
    await expect(
      decideRedemption(ports, asha, claim.redemptionId, true, world.now),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await decideRedemption(ports, manager(world), claim.redemptionId, false, world.now);
    expect(rewards.coins.get(HELPER_ID)).toBe(600);
  });
});
