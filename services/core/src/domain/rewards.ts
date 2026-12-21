// Home's numbers per role, payments, delivery videos, wallets, coins and gifts (21 Dec, at the
// humans' request; shapes in packages/shared/src/rewards.ts and money.ts).
// - A helper pays up front (Razorpay, UPI, or TEST mode until the keys exist).
// - A delivery partner uploads a video after delivering. A manager checks it within 30 minutes,
//   or it is approved automatically. Approval pays the delivery fee into their wallet and 10
//   coins (and 10 coins to the helper who paid). The video is then deleted for good.
// - Money only ever moves in the same transaction as the decision that earns it.
import type {
  IncidentAggregate,
  IncidentStore,
  PaymentGateway,
  ProofRecord,
  ProofVideoStore,
  RedemptionRecord,
  RewardsStore,
  UserRecord,
} from '@frostlink/backend';
import { proofPrefix } from '@frostlink/backend';
import {
  COINS,
  DomainError,
  GIFTS,
  PROOF_HOLD_REASONS,
  PROOF_REVIEW_MINUTES,
  PROOF_REVIEW_REASONS,
  PROOF_TRUST,
  deliveryFee,
  foodMinimum,
  moneyForPhone,
  newUlid,
  scaledMs,
  type FundRequest,
  type FundingNeedList,
  type IncidentListView,
  type ManagerProofList,
  type MoneySummary,
  type MyStats,
  type PaymentStart,
  type PaymentVerify,
  type Payout,
  type PayoutList,
  type ProofLink,
  type ProofLinkRequest,
  type ProofReviewReason,
  type ProofView,
  type RedeemRequest,
  type Redemption,
  type RedemptionList,
  type TimerTask,
  type Wallet,
  type YearMoney,
} from '@frostlink/shared';
import { personRef } from './areas.ts';
import type { TimerScheduler } from './incidents/ports.ts';

export interface RewardsPorts {
  incidents: IncidentStore;
  rewards: RewardsStore;
  videos: ProofVideoStore;
  payments: PaymentGateway;
  timers: TimerScheduler;
  timeScale: number;
  /** Logs a failed video delete; the 2-day lifecycle rule removes it anyway. */
  warn?: (message: string, details: Record<string, unknown>) => void;
}

/** Every page of a list (a person's own history is small: tens of items, not thousands). */
async function allOf(
  incidents: IncidentStore,
  view: IncidentListView,
  user: UserRecord,
  areaIds: string[] = [],
): Promise<IncidentAggregate[]> {
  const all: IncidentAggregate[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 20; page += 1) {
    const result = await incidents.list({
      view,
      userId: user.userId,
      areaIds,
      limit: 100,
      ...(cursor ? { cursor } : {}),
    });
    all.push(...result.items);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return all;
}

const UNSUCCESSFUL_STATES = new Set(['UNMET', 'CANCELLED']);
const ENDED_PLACE_STATES = new Set(['RELEASED', 'TIMED_OUT', 'REMOVED']);
const PAID_STATES = new Set(['PAID', 'UPI_CLAIMED', 'TEST']);

// ---------------------------------------------------------------- Home numbers

/** GET /me/stats. */
export async function getMyStats(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
): Promise<MyStats> {
  const money = moneyForPhone(phone);
  const mine = await allOf(ports.incidents, 'MINE', user);
  const reporter = {
    total: mine.length,
    successful: mine.filter(({ incident }) => incident.state === 'RESOLVED').length,
    unsuccessful: mine.filter(({ incident }) => UNSUCCESSFUL_STATES.has(incident.state)).length,
    open: 0,
  };
  reporter.open = reporter.total - reporter.successful - reporter.unsuccessful;

  // A delivery partner is someone a manager approved at least once. Success = a verified video.
  let delivery: MyStats['delivery'] = null;
  if (user.approvedAt !== null) {
    const proofs = new Map(
      (await ports.rewards.proofsBy(user.userId)).map((proof) => [proof.incidentId, proof]),
    );
    const counts = { total: 0, successful: 0, unsuccessful: 0, inProgress: 0 };
    for (const { incident, places } of await allOf(ports.incidents, 'OFFERS', user)) {
      const place = places.find((candidate) => candidate.userId === user.userId);
      if (!place) continue; // offered, never accepted
      counts.total += 1;
      const proof = proofs.get(incident.incidentId);
      if (proof?.state === 'VERIFIED') counts.successful += 1;
      else if (
        proof?.state === 'REJECTED' ||
        ENDED_PLACE_STATES.has(place.state) ||
        UNSUCCESSFUL_STATES.has(incident.state)
      ) {
        counts.unsuccessful += 1;
      } else counts.inProgress += 1;
    }
    delivery = {
      ...counts,
      rating:
        user.ratingCount > 0 ? Math.round((user.ratingSum / user.ratingCount) * 10) / 10 : null,
      ratings: user.ratingCount,
      wallet: user.walletBalance,
    };
  }

  const fundings = await ports.rewards.fundingsBy(user.userId);
  const paid = fundings.filter((funding) => PAID_STATES.has(funding.state));
  return {
    reporter,
    delivery,
    helper: {
      helped: paid.length,
      waiting: fundings.length - paid.length,
      spent: paid.reduce((sum, funding) => sum + funding.amount, 0),
    },
    currency: user.walletCurrency ?? money.currency,
    coins: user.coins,
  };
}

// ---------------------------------------------------------------- payments

const FUNDABLE_STATES = new Set(['OPEN', 'ASSIGNED', 'IN_PROGRESS']);
/** A payment that never finished frees the request again after this long. */
const ABANDONED_PAYMENT_MS = 15 * 60 * 1000;
/** Currencies Razorpay counts in whole units. */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP']);

/** GET /funding/needs: open help requests in an area that nobody pays for yet. No location. */
export async function listFundingNeeds(
  ports: RewardsPorts,
  user: UserRecord,
  areaId: string,
): Promise<FundingNeedList> {
  const open = (await allOf(ports.incidents, 'AREA', user, [areaId])).filter(
    ({ incident }) =>
      incident.type === 'HELP' &&
      FUNDABLE_STATES.has(incident.state) &&
      incident.reporterId !== user.userId,
  );
  const cutoff = Date.now() - ABANDONED_PAYMENT_MS;
  const unfunded = [];
  for (const { incident } of open) {
    const funding = await ports.rewards.getFunding(incident.incidentId);
    const abandoned = funding?.state === 'PENDING' && Date.parse(funding.createdAt) < cutoff;
    if (!funding || abandoned) unfunded.push(incident);
  }
  return {
    items: unfunded.map((incident) => ({
      incidentId: incident.incidentId,
      category: incident.category,
      people: incident.report.people,
      quantity: incident.report.quantity,
      createdAt: incident.createdAt,
      needBy: incident.needBy,
    })),
  };
}

/**
 * POST /incidents/{id}/funding: "I'll pay for this". Food has a minimum worth ₹100 in the
 * helper's own currency. Returns what the app must do to take the money.
 */
export async function startPayment(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
  incidentId: string,
  request: FundRequest,
  now: Date,
): Promise<PaymentStart> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate || aggregate.incident.type !== 'HELP') {
    throw new DomainError('NOT_FOUND', 'No such help request');
  }
  const { incident } = aggregate;
  if (incident.reporterId === user.userId) {
    throw new DomainError('FORBIDDEN', 'You asked for this help yourself');
  }
  if (!FUNDABLE_STATES.has(incident.state)) {
    throw new DomainError('INVALID_STATE', 'This request is no longer open');
  }
  const money = moneyForPhone(phone);
  if (incident.category === 'FOOD' && request.amount < foodMinimum(money)) {
    throw new DomainError('BELOW_MINIMUM', 'Food orders have a minimum', {
      field: 'body.amount',
      details: { minimum: foodMinimum(money), currency: money.currency },
    });
  }
  const settings = await ports.payments.settings();
  const base = {
    incidentId,
    helperId: user.userId,
    helper: personRef(user),
    item: request.item,
    amount: request.amount,
    currency: money.currency,
    method: request.method,
    reference: null,
    createdAt: now.toISOString(),
  };
  const pendingBefore = new Date(now.getTime() - ABANDONED_PAYMENT_MS).toISOString();

  if (request.method === 'RAZORPAY' && settings.razorpay) {
    const amountMinor = ZERO_DECIMAL.has(money.currency)
      ? Math.round(request.amount)
      : Math.round(request.amount * 100);
    const orderId = await ports.payments.createOrder(amountMinor, money.currency, incidentId);
    await ports.rewards.createFunding({ ...base, state: 'PENDING', orderId }, pendingBefore);
    return {
      mode: 'RAZORPAY',
      keyId: settings.razorpay.keyId,
      orderId,
      amountMinor,
      currency: money.currency,
    };
  }
  if (request.method === 'UPI' && settings.upiId && money.currency === 'INR') {
    await ports.rewards.createFunding({ ...base, state: 'PENDING', orderId: null }, pendingBefore);
    return {
      mode: 'UPI',
      upiId: settings.upiId,
      payeeName: 'FrostLink',
      amount: request.amount,
      note: `FrostLink ${incidentId.slice(-8)}`,
    };
  }
  // Not configured yet: record it as a test payment, clearly labelled. No money moves.
  await ports.rewards.createFunding({ ...base, state: 'TEST', orderId: null }, pendingBefore);
  return { mode: 'TEST' };
}

/** POST /incidents/{id}/funding/verify: Razorpay's signature, or the UPI reference. */
export async function verifyPayment(
  ports: RewardsPorts,
  user: UserRecord,
  incidentId: string,
  request: PaymentVerify,
): Promise<void> {
  const funding = await ports.rewards.getFunding(incidentId);
  if (funding?.helperId !== user.userId) {
    throw new DomainError('NOT_FUNDER', 'You are not paying for this request');
  }
  if (request.method === 'RAZORPAY') {
    const valid =
      funding.orderId === request.orderId &&
      (await ports.payments.signatureValid(request.orderId, request.paymentId, request.signature));
    if (!valid) throw new DomainError('PAYMENT_FAILED', 'The payment could not be confirmed');
    await ports.rewards.completePayment(incidentId, user.userId, 'PAID', request.paymentId);
    return;
  }
  await ports.rewards.completePayment(incidentId, user.userId, 'UPI_CLAIMED', request.reference);
}

// ---------------------------------------------------------------- delivery videos

/** Why a video needs a person (risk-based checking, 21 Dec); empty means approve at once. */
export function proofReviewReasons(input: {
  verified: number;
  rejectedBefore: boolean;
  ratingSum: number;
  ratingCount: number;
  problem: boolean;
  spotCheck: boolean;
}): ProofReviewReason[] {
  const reasons: ProofReviewReason[] = [];
  if (input.problem) reasons.push('PROBLEM');
  if (input.rejectedBefore) reasons.push('REJECTED_BEFORE');
  if (
    input.ratingCount >= PROOF_TRUST.minRatings &&
    input.ratingSum / input.ratingCount < PROOF_TRUST.minRating
  ) {
    reasons.push('LOW_RATING');
  }
  if (input.verified < PROOF_TRUST.verifiedNeeded) reasons.push('NEW_PARTNER');
  if (reasons.length === 0 && input.spotCheck) reasons.push('SPOT_CHECK');
  return reasons;
}

/** The same delivery always gets the same answer, so a retried upload can't dodge a check. */
export function isSpotCheck(incidentId: string, userId: string): boolean {
  let hash = 0;
  for (const char of `${incidentId}#${userId}`) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 100 < PROOF_TRUST.spotCheckPercent;
}

const isHeld = (reasons: readonly ProofReviewReason[]) =>
  reasons.some((reason) => PROOF_HOLD_REASONS.includes(reason));

/** Older videos (before risk checks) have no reasons: they sort with new partners. */
function riskRank(proof: ProofRecord): number {
  const ranks = (proof.reasons ?? ['NEW_PARTNER']).map((reason) =>
    PROOF_REVIEW_REASONS.indexOf(reason),
  );
  return Math.min(...ranks, PROOF_REVIEW_REASONS.length);
}

async function finishedPlace(ports: RewardsPorts, user: UserRecord, incidentId: string) {
  const aggregate = await ports.incidents.get(incidentId);
  const place = aggregate?.places.find((candidate) => candidate.userId === user.userId);
  if (!aggregate || place?.state !== 'FINISHED') {
    throw new DomainError('INVALID_STATE', 'Upload the video after you finish the delivery');
  }
  return aggregate;
}

/** POST /incidents/{id}/proof-link: where to upload the delivery video. */
export async function createProofLink(
  ports: RewardsPorts,
  user: UserRecord,
  incidentId: string,
  request: ProofLinkRequest,
  now: Date,
): Promise<ProofLink> {
  await finishedPlace(ports, user, incidentId);
  if (await ports.rewards.getProof(incidentId, user.userId)) {
    throw new DomainError('INVALID_STATE', 'This delivery already has a video');
  }
  return ports.videos.uploadLink(incidentId, user.userId, request.contentType, now);
}

function toProofView(proof: ProofRecord): ProofView {
  return {
    state: proof.state,
    uploadedAt: proof.uploadedAt,
    dueAt: proof.dueAt,
    decidedAt: proof.decidedAt,
    auto: proof.auto,
    hold: isHeld(proof.reasons ?? []),
  };
}

/** POST /incidents/{id}/proof: the video is uploaded; the 30-minute check starts. */
export async function submitProof(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
  incidentId: string,
  key: string,
  now: Date,
): Promise<ProofView> {
  const aggregate = await finishedPlace(ports, user, incidentId);
  if (!key.startsWith(proofPrefix(incidentId, user.userId)) || !(await ports.videos.exists(key))) {
    throw new DomainError('VALIDATION_FAILED', 'Upload the video first', { field: 'body.key' });
  }
  const money = moneyForPhone(phone);
  const history = (await ports.rewards.proofsBy(user.userId)).filter(
    (proof) => proof.incidentId !== incidentId,
  );
  const reasons = proofReviewReasons({
    verified: history.filter((proof) => proof.state === 'VERIFIED').length,
    rejectedBefore: history.some((proof) => proof.state === 'REJECTED'),
    ratingSum: user.ratingSum,
    ratingCount: user.ratingCount,
    problem: aggregate.incident.state === 'ESCALATED',
    spotCheck: isSpotCheck(incidentId, user.userId),
  });
  const dueAt = new Date(now.getTime() + scaledMs(PROOF_REVIEW_MINUTES, ports.timeScale));
  const record: ProofRecord = {
    incidentId,
    userId: user.userId,
    partner: personRef(user),
    category: aggregate.incident.category,
    key,
    state: 'PENDING',
    uploadedAt: now.toISOString(),
    dueAt: dueAt.toISOString(),
    decidedAt: null,
    decidedBy: null,
    auto: false,
    fee: deliveryFee(money),
    currency: money.currency,
    reasons,
    areaId: aggregate.incident.areaId,
  };
  await ports.rewards.createProof(record);
  // A trusted partner's video passes at once: no manager, and the video is deleted now.
  if (reasons.length === 0) {
    return toProofView(await decide(ports, incidentId, user.userId, true, null, now));
  }
  await ports.timers.schedule(
    { kind: 'PROOF_AUTO_APPROVE', incidentId, userId: user.userId },
    dueAt,
  );
  return toProofView(record);
}

/** The caller's own delivery video, for the request page. */
export async function myProof(
  ports: RewardsPorts,
  user: UserRecord,
  incidentId: string,
): Promise<ProofView | null> {
  const proof = await ports.rewards.getProof(incidentId, user.userId);
  return proof ? toProofView(proof) : null;
}

/** GET /manager/proofs: the videos that need a person, in the manager's own areas (the admin
 * sees every area), riskiest first, each with a 5-minute view link. */
export async function managerProofs(
  ports: RewardsPorts,
  manager?: UserRecord,
): Promise<ManagerProofList> {
  const mine = (proof: ProofRecord) =>
    !manager ||
    manager.role === 'ADMIN' ||
    proof.areaId === undefined ||
    manager.managerOf.includes(proof.areaId);
  const pending = (await ports.rewards.pendingProofs()).filter(mine);
  const items = [];
  for (const proof of pending.sort(
    (a, b) => riskRank(a) - riskRank(b) || a.dueAt.localeCompare(b.dueAt),
  )) {
    const reasons = proof.reasons ?? [];
    items.push({
      incidentId: proof.incidentId,
      category: proof.category,
      partner: { ...proof.partner, userId: proof.userId },
      uploadedAt: proof.uploadedAt,
      dueAt: proof.dueAt,
      videoUrl: proof.key ? await ports.videos.viewUrl(proof.key) : null,
      reasons,
      hold: isHeld(reasons),
    });
  }
  return { items };
}

async function decide(
  ports: RewardsPorts,
  incidentId: string,
  userId: string,
  approve: boolean,
  by: string | null,
  now: Date,
): Promise<ProofRecord> {
  const proof = await ports.rewards.getProof(incidentId, userId);
  if (!proof) throw new DomainError('NOT_FOUND', 'No such delivery video');
  const funding = approve ? await ports.rewards.getFunding(incidentId) : null;
  const decided = await ports.rewards.decideProof(
    incidentId,
    userId,
    { approve, by, at: now.toISOString(), auto: by === null },
    approve
      ? {
          fee: proof.fee,
          currency: proof.currency,
          coins: COINS.DELIVERY,
          entryId: newUlid(now),
          helper:
            funding && PAID_STATES.has(funding.state)
              ? { userId: funding.helperId, coins: COINS.FUNDING }
              : null,
        }
      : null,
  );
  // Checked: the video is deleted for good (the decision already happened either way).
  if (proof.key) {
    await ports.videos.delete(proof.key).catch((error: unknown) => {
      ports.warn?.('delivery video not deleted', { incidentId, error: String(error) });
    });
  }
  return decided;
}

/** POST /manager/proofs/{incidentId}/{userId}/decision. A manager can't check their own. */
export async function decideProof(
  ports: RewardsPorts,
  manager: UserRecord,
  incidentId: string,
  userId: string,
  approve: boolean,
  now: Date,
): Promise<ProofView> {
  if (userId === manager.userId) {
    throw new DomainError('FORBIDDEN', 'Another manager checks your own delivery');
  }
  return toProofView(await decide(ports, incidentId, userId, approve, manager.userId, now));
}

/** The 30-minute timer: still unchecked, so it is approved. A late or repeated timer is a no-op. */
export async function autoApproveProof(
  ports: RewardsPorts,
  task: TimerTask,
  now: Date,
): Promise<void> {
  if (!task.userId) return;
  const proof = await ports.rewards.getProof(task.incidentId, task.userId);
  if (proof?.state !== 'PENDING' || Date.parse(proof.dueAt) > now.getTime()) return;
  // A complaint, an earlier rejection or low ratings: a person must decide, not the clock.
  if (isHeld(proof.reasons ?? [])) return;
  try {
    await decide(ports, task.incidentId, task.userId, true, null, now);
  } catch (error) {
    // A manager decided at the same moment: nothing more to do.
    if (!(error instanceof DomainError && error.code === 'INVALID_STATE')) throw error;
  }
}

// ---------------------------------------------------------------- money by month

/** Year and month (1–12) of an instant, in India time like the rest of the app. */
function yearMonth(iso: string): { year: number; month: number } {
  const ist = new Date(Date.parse(iso) + 5.5 * 60 * 60 * 1000);
  return { year: ist.getUTCFullYear(), month: ist.getUTCMonth() + 1 };
}

/**
 * GET /me/money: what the person earned (verified delivery fees), spent (payments) and the coins
 * they got, per month. Coins: 10 per verified delivery, 10 per paid request once its delivery is
 * verified, 5 per resolved report.
 */
export async function getMoneySummary(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
  now: Date,
): Promise<MoneySummary> {
  const years = new Map<number, YearMoney>();
  const bucket = (iso: string) => {
    const { year, month } = yearMonth(iso);
    let entry = years.get(year);
    if (!entry) {
      entry = {
        year,
        earned: 0,
        spent: 0,
        coins: 0,
        months: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          earned: 0,
          spent: 0,
          coins: 0,
        })),
      };
      years.set(year, entry);
    }
    const monthEntry = entry.months[month - 1];
    if (!monthEntry) throw new Error('month out of range');
    return { year: entry, month: monthEntry };
  };
  const add = (iso: string, field: 'earned' | 'spent' | 'coins', amount: number) => {
    if (amount === 0) return;
    const { year, month } = bucket(iso);
    year[field] += amount;
    month[field] += amount;
  };

  bucket(now.toISOString()); // the current year is always there
  for (const entry of await ports.rewards.walletEntries(user.userId)) {
    if (entry.type === 'EARNED') add(entry.at, 'earned', entry.amount);
  }
  for (const proof of await ports.rewards.proofsBy(user.userId)) {
    if (proof.state === 'VERIFIED' && proof.decidedAt)
      add(proof.decidedAt, 'coins', COINS.DELIVERY);
  }
  for (const funding of await ports.rewards.fundingsBy(user.userId)) {
    if (!PAID_STATES.has(funding.state)) continue;
    add(funding.createdAt, 'spent', funding.amount);
    // The helper's coins come when a delivery of that request is verified.
    const aggregate = await ports.incidents.get(funding.incidentId);
    for (const place of aggregate?.places ?? []) {
      const proof = await ports.rewards.getProof(funding.incidentId, place.userId);
      if (proof?.state === 'VERIFIED' && proof.decidedAt) {
        add(proof.decidedAt, 'coins', COINS.FUNDING);
        break;
      }
    }
  }
  for (const { incident } of await allOf(ports.incidents, 'MINE', user)) {
    if (incident.state === 'RESOLVED' && incident.closedAt) {
      add(incident.closedAt, 'coins', COINS.REPORT_RESOLVED);
    }
  }
  return {
    currency: user.walletCurrency ?? moneyForPhone(phone).currency,
    years: [...years.values()].sort((a, b) => b.year - a.year),
  };
}

// ---------------------------------------------------------------- wallet and payouts

export async function getWallet(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
): Promise<Wallet> {
  const entries = await ports.rewards.walletEntries(user.userId);
  return {
    balance: user.walletBalance,
    currency: user.walletCurrency ?? moneyForPhone(phone).currency,
    upiId: user.upiId,
    entries: entries.map((entry) => ({
      entryId: entry.entryId,
      type: entry.type,
      amount: entry.amount,
      currency: entry.currency,
      at: entry.at,
      incidentId: entry.incidentId,
      state: entry.state,
    })),
  };
}

export async function setUpiId(ports: RewardsPorts, user: UserRecord, upiId: string) {
  await ports.rewards.setUpiId(user.userId, upiId);
}

function toPayout(record: {
  payoutId: string;
  person: Payout['person'];
  upiId: string;
  amount: number;
  currency: string;
  state: Payout['state'];
  requestedAt: string;
  decidedAt: string | null;
}): Payout {
  return {
    payoutId: record.payoutId,
    person: record.person,
    upiId: record.upiId,
    amount: record.amount,
    currency: record.currency,
    state: record.state,
    requestedAt: record.requestedAt,
    decidedAt: record.decidedAt,
  };
}

/** POST /me/payouts: the whole wallet, to the partner's UPI ID; a manager pays it. */
export async function requestPayout(
  ports: RewardsPorts,
  user: UserRecord,
  phone: string | null,
  now: Date,
): Promise<Payout> {
  if (user.walletBalance <= 0) throw new DomainError('NOTHING_TO_PAY_OUT', 'The wallet is empty');
  if (!user.upiId) throw new DomainError('NO_UPI_ID', 'Add your UPI ID first');
  const record = {
    payoutId: newUlid(now),
    entryId: newUlid(now),
    userId: user.userId,
    person: personRef(user),
    upiId: user.upiId,
    amount: user.walletBalance,
    currency: user.walletCurrency ?? moneyForPhone(phone).currency,
    state: 'PENDING' as const,
    requestedAt: now.toISOString(),
    decidedAt: null,
    decidedBy: null,
  };
  await ports.rewards.requestPayout(record);
  return toPayout(record);
}

export async function allPayouts(ports: RewardsPorts): Promise<PayoutList> {
  return { items: (await ports.rewards.payouts()).map(toPayout) };
}

/** POST /manager/payouts/{id}/decision: paid by UPI, or refused (money back in the wallet). */
export async function decidePayout(
  ports: RewardsPorts,
  manager: UserRecord,
  payoutId: string,
  paid: boolean,
  now: Date,
): Promise<Payout> {
  const payout = (await ports.rewards.payouts()).find((item) => item.payoutId === payoutId);
  if (!payout) throw new DomainError('NOT_FOUND', 'No such payout');
  if (payout.userId === manager.userId) {
    throw new DomainError('FORBIDDEN', 'Another manager pays you out');
  }
  return toPayout(
    await ports.rewards.decidePayout(payoutId, paid, manager.userId, now.toISOString()),
  );
}

// ---------------------------------------------------------------- gifts

function toRedemption(record: RedemptionRecord): Redemption {
  return {
    redemptionId: record.redemptionId,
    giftId: record.giftId,
    coins: record.coins,
    state: record.state,
    person: record.person,
    requestedAt: record.requestedAt,
    decidedAt: record.decidedAt,
  };
}

/** POST /me/redemptions: spend coins on a gift; a manager hands it over. */
export async function redeemGift(
  ports: RewardsPorts,
  user: UserRecord,
  request: RedeemRequest,
  now: Date,
): Promise<Redemption> {
  const gift = GIFTS.find((candidate) => candidate.giftId === request.giftId);
  if (!gift) throw new DomainError('NOT_FOUND', 'No such gift');
  if (user.coins < gift.coins) throw new DomainError('NOT_ENOUGH_COINS', 'Not enough coins');
  const record: RedemptionRecord = {
    redemptionId: newUlid(now),
    userId: user.userId,
    person: personRef(user),
    giftId: gift.giftId,
    coins: gift.coins,
    state: 'PENDING',
    requestedAt: now.toISOString(),
    decidedAt: null,
    decidedBy: null,
  };
  await ports.rewards.redeem(record);
  return toRedemption(record);
}

export async function myRedemptions(
  ports: RewardsPorts,
  user: UserRecord,
): Promise<RedemptionList> {
  const all = await ports.rewards.redemptions();
  return { items: all.filter((item) => item.userId === user.userId).map(toRedemption) };
}

/** GET /manager/redemptions: every claim, newest first (managers and the admin). */
export async function allRedemptions(ports: RewardsPorts): Promise<RedemptionList> {
  return { items: (await ports.rewards.redemptions()).map(toRedemption) };
}

/** POST /manager/redemptions/{id}/decision. A manager can't decide their own claim. */
export async function decideRedemption(
  ports: RewardsPorts,
  user: UserRecord,
  redemptionId: string,
  approve: boolean,
  now: Date,
): Promise<Redemption> {
  const claim = (await ports.rewards.redemptions()).find(
    (item) => item.redemptionId === redemptionId,
  );
  if (!claim) throw new DomainError('NOT_FOUND', 'No such gift request');
  if (claim.userId === user.userId) {
    throw new DomainError('FORBIDDEN', 'Another manager decides your own gift request');
  }
  return toRedemption(
    await ports.rewards.decide(redemptionId, approve, user.userId, now.toISOString()),
  );
}
