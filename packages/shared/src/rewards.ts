// Roles on Home, payments, delivery videos, wallets, coins and gifts (21 Dec, at the humans'
// request).
// - Reporter: posts where people are suffering.
// - Helper: pays for an item (UPI or Razorpay; a test mode until the keys are added). Items come
//   from a FrostLink/NGO stock, so the money goes to the FrostLink fund.
// - Delivery partner: a manager-verified volunteer. After delivering they upload a short video.
//   A manager verifies it within 30 minutes, or it is approved automatically; either way the
//   video is then deleted for good. On approval the partner earns the delivery fee (₹50, or the
//   local equivalent) into their wallet and 10 coins, and it counts as a successful order.
// - Coins: 10 per verified delivery, 10 to the helper who paid for it, 5 when a report is
//   resolved. Spent on gifts, which a manager approves and hands over.
import { z } from 'zod';
import type { IsoDateTime, PersonRef, Ulid } from './common.ts';
import type { ReportCategory } from './reports.ts';

export const COINS = { DELIVERY: 10, FUNDING: 10, REPORT_RESOLVED: 5 } as const;
/** How long a manager has to check a delivery video before it is approved automatically. */
export const PROOF_REVIEW_MINUTES = 30;
export const PROOF_MAX_BYTES = 50 * 1024 * 1024;
export const PROOF_CONTENT_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'] as const;

/** Gift tiers by coin price. Names and descriptions live in locales/en.json under gifts.items. */
export const GIFTS = [
  { giftId: 'GIFT_500', coins: 500 },
  { giftId: 'GIFT_750', coins: 750 },
  { giftId: 'GIFT_1500', coins: 1500 },
  { giftId: 'GIFT_2500', coins: 2500 },
  { giftId: 'GIFT_5000', coins: 5000 },
] as const;
export const GIFT_IDS = ['GIFT_500', 'GIFT_750', 'GIFT_1500', 'GIFT_2500', 'GIFT_5000'] as const;
export type GiftId = (typeof GIFT_IDS)[number];

// ------------------------------------------------------------------ payments

export const PAYMENT_METHODS = ['UPI', 'RAZORPAY'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
/**
 * PENDING: waiting for the payment to finish. PAID: Razorpay confirmed it (signature checked).
 * UPI_CLAIMED: the helper says they paid by UPI and gave the reference; FrostLink reconciles it.
 * TEST: test mode (no keys configured), no real money moved.
 */
export const PAYMENT_STATES = ['PENDING', 'PAID', 'UPI_CLAIMED', 'TEST'] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

/** POST /incidents/{incidentId}/funding: "I'll pay for this". Amount in the helper's currency. */
export const FundRequestSchema = z
  .object({
    item: z.string().trim().min(2).max(60),
    amount: z.number().positive().max(10_000_000),
    method: z.enum(PAYMENT_METHODS),
  })
  .strict();
export type FundRequest = z.infer<typeof FundRequestSchema>;

/** What the app does next to take the payment. */
export type PaymentStart =
  | { mode: 'TEST' }
  | {
      mode: 'RAZORPAY';
      keyId: string;
      orderId: string;
      amountMinor: number;
      currency: string;
    }
  | { mode: 'UPI'; upiId: string; payeeName: string; amount: number; note: string };

/** POST /incidents/{incidentId}/funding/verify: finish the payment. */
export const PaymentVerifySchema = z.discriminatedUnion('method', [
  z
    .object({
      method: z.literal('RAZORPAY'),
      orderId: z.string().min(1).max(64),
      paymentId: z.string().min(1).max(64),
      signature: z.string().regex(/^[0-9a-f]{64}$/),
    })
    .strict(),
  z
    .object({
      method: z.literal('UPI'),
      reference: z
        .string()
        .trim()
        .regex(/^[0-9A-Za-z]{6,30}$/),
    })
    .strict(),
]);
export type PaymentVerify = z.infer<typeof PaymentVerifySchema>;

/** Who pays for a request, as the reporter, delivery partners and the helper see it. */
export interface Funding {
  helper: PersonRef;
  item: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  state: PaymentState;
  createdAt: IsoDateTime;
}

/** GET /funding/needs?areaId=: open help requests nobody pays for yet. Never a location. */
export const FundingNeedsQuerySchema = z.object({ areaId: z.string().min(1).max(64) }).strict();
export interface FundingNeed {
  incidentId: Ulid;
  category: ReportCategory;
  people: number | null;
  quantity: number | null;
  createdAt: IsoDateTime;
  needBy: IsoDateTime | null;
}
export interface FundingNeedList {
  items: FundingNeed[];
}

// ------------------------------------------------------------------ delivery videos

export const PROOF_STATES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;
export type ProofState = (typeof PROOF_STATES)[number];

// Risk-based checking (21 Dec): managers can't watch every video, so only risky ones reach them.
// A trusted partner's video is approved the moment it is uploaded. The rest go to the managers
// of that area, riskiest first. A random few trusted videos are spot-checked too.
/** Why a video needs a person, most serious first (the queue's order). */
export const PROOF_REVIEW_REASONS = [
  'PROBLEM', // the request was escalated, e.g. after a complaint
  'REJECTED_BEFORE', // a video of theirs was rejected before
  'LOW_RATING', // reporters rate their deliveries low
  'NEW_PARTNER', // fewer than PROOF_TRUST.verifiedNeeded approved videos so far
  'SPOT_CHECK', // a random check of a trusted partner
] as const;
export type ProofReviewReason = (typeof PROOF_REVIEW_REASONS)[number];
/** These never pass on the 30-minute timer: a person must decide. */
export const PROOF_HOLD_REASONS: readonly ProofReviewReason[] = [
  'PROBLEM',
  'REJECTED_BEFORE',
  'LOW_RATING',
];
export const PROOF_TRUST = {
  /** Approved videos before a partner's videos skip the manager. */
  verifiedNeeded: 5,
  /** Below this average (once there are minRatings ratings) every video is checked. */
  minRating: 3.5,
  minRatings: 3,
  /** Share of trusted partners' videos still checked by a person. */
  spotCheckPercent: 5,
} as const;

/** POST /incidents/{incidentId}/proof-link: where to upload the video (a presigned POST). */
export const ProofLinkRequestSchema = z
  .object({
    contentType: z.enum(PROOF_CONTENT_TYPES),
    bytes: z.number().int().min(1).max(PROOF_MAX_BYTES),
  })
  .strict();
export type ProofLinkRequest = z.infer<typeof ProofLinkRequestSchema>;
export interface ProofLink {
  url: string;
  fields: Record<string, string>;
  key: string;
  expiresAt: IsoDateTime;
}

/** POST /incidents/{incidentId}/proof: the video is uploaded; start the 30-minute check. */
export const ProofSubmitSchema = z.object({ key: z.string().min(1).max(300) }).strict();

/** The partner's own delivery video, on the request page. */
export interface ProofView {
  state: ProofState;
  uploadedAt: IsoDateTime;
  dueAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
  auto: boolean;
  /** Waiting for a person: the 30-minute timer won't approve it (risk-based checks, 21 Dec). */
  hold?: boolean;
}

/** GET /manager/proofs: videos waiting, each with a 5-minute view link. */
export interface ManagerProof {
  incidentId: Ulid;
  category: ReportCategory;
  partner: PersonRef & { userId: string };
  uploadedAt: IsoDateTime;
  dueAt: IsoDateTime;
  videoUrl: string | null;
  /** Why this one needs a person (risk-based checking, 21 Dec). */
  reasons: ProofReviewReason[];
  /** True when the 30-minute timer will not approve it: a person must decide. */
  hold: boolean;
}
export interface ManagerProofList {
  items: ManagerProof[];
}
export const ProofParamsSchema = z
  .object({ incidentId: z.string().min(1).max(40), userId: z.string().min(1).max(64) })
  .strict();
export const ProofDecisionSchema = z.object({ approve: z.boolean() }).strict();

// ------------------------------------------------------------------ wallet and payouts

/** A UPI ID like name@okaxis. */
export const UpiIdSchema = z
  .string()
  .trim()
  .regex(/^[\w.-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/);
export const SetUpiRequestSchema = z.object({ upiId: UpiIdSchema }).strict();

export const WALLET_ENTRY_TYPES = ['EARNED', 'PAYOUT'] as const;
export const PAYOUT_STATES = ['PENDING', 'PAID', 'REFUSED'] as const;
export type PayoutState = (typeof PAYOUT_STATES)[number];

export interface WalletEntry {
  entryId: Ulid;
  type: (typeof WALLET_ENTRY_TYPES)[number];
  amount: number;
  currency: string;
  at: IsoDateTime;
  incidentId: Ulid | null;
  /** Payouts only. */
  state: PayoutState | null;
}
export interface Wallet {
  balance: number;
  currency: string;
  upiId: string | null;
  entries: WalletEntry[];
}

export interface Payout {
  payoutId: Ulid;
  person: PersonRef;
  upiId: string;
  amount: number;
  currency: string;
  state: PayoutState;
  requestedAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
}
export interface PayoutList {
  items: Payout[];
}
export const PayoutParamsSchema = z.object({ payoutId: z.string().min(1).max(40) }).strict();
export const PayoutDecisionSchema = z.object({ paid: z.boolean() }).strict();

// ------------------------------------------------------------------ Home numbers

/** GET /me/stats: the numbers on Home, per role. */
export interface MyStats {
  reporter: { total: number; successful: number; unsuccessful: number; open: number };
  /** Null until the person has ever been approved to deliver. */
  delivery: {
    total: number;
    /** Verified by video. */
    successful: number;
    unsuccessful: number;
    inProgress: number;
    /** Average of the reporters' 1–5 ratings, or null before the first one. */
    rating: number | null;
    ratings: number;
    wallet: number;
  } | null;
  helper: { helped: number; waiting: number; spent: number };
  currency: string;
  coins: number;
}

// ------------------------------------------------------------------ money by month

/** One month's money (21 Dec): earned = verified delivery fees, spent = payments made. */
export interface MonthMoney {
  /** 1–12. */
  month: number;
  earned: number;
  spent: number;
  coins: number;
}
export interface YearMoney {
  year: number;
  earned: number;
  spent: number;
  coins: number;
  /** All 12 months, January first. */
  months: MonthMoney[];
}
/** GET /me/money: every year with activity (and the current year), newest first. */
export interface MoneySummary {
  currency: string;
  years: YearMoney[];
}

// ------------------------------------------------------------------ gifts

/** POST /me/redemptions: spend coins on a gift. */
export const RedeemRequestSchema = z.object({ giftId: z.enum(GIFT_IDS) }).strict();
export type RedeemRequest = z.infer<typeof RedeemRequestSchema>;

export const REDEMPTION_STATES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type RedemptionState = (typeof REDEMPTION_STATES)[number];

export interface Redemption {
  redemptionId: Ulid;
  giftId: GiftId;
  coins: number;
  state: RedemptionState;
  person: PersonRef;
  requestedAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
}
export interface RedemptionList {
  items: Redemption[];
}

/** POST /manager/redemptions/{redemptionId}/decision: hand it over, or refuse and refund. */
export const RedemptionDecisionSchema = z.object({ approve: z.boolean() }).strict();
export type RedemptionDecision = z.infer<typeof RedemptionDecisionSchema>;
export const RedemptionParamsSchema = z
  .object({ redemptionId: z.string().min(1).max(40) })
  .strict();
