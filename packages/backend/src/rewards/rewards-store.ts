// Storage ports for payments, delivery videos, wallets, coins and gifts (added 21 Dec).
//   Incidents  pk=INC#<id>  sk=FUNDING          byPerson (personKey=FUNDER#<user>)
//   Incidents  pk=INC#<id>  sk=PROOF#<user>     byPerson (personKey=PROOF#PENDING while waiting,
//                                                then PROOF#<user>)
//   Users      pk=USER#<id> sk=PROFILE          coins, walletBalance (ADD only; never a profile save)
//   Users      pk=USER#<id> sk=WALLET#<ULID>    wallet history
//   Users      pk=REDEMPTIONS sk=<ULID>         gift claims
//   Users      pk=PAYOUTS sk=<ULID>             payout requests
// Coins and money move only inside transactions with the thing that earns or spends them, so a
// balance can't go below zero and nothing is paid or refunded twice.
import type {
  AreaId,
  GiftId,
  IsoDateTime,
  PaymentMethod,
  PaymentState,
  PayoutState,
  PersonRef,
  ProofReviewReason,
  ProofState,
  RedemptionState,
  ReportCategory,
  Ulid,
  UserId,
} from '@frostlink/shared';

export interface FundingRecord {
  incidentId: Ulid;
  helperId: UserId;
  /** First name only (TRU-7). */
  helper: PersonRef;
  item: string;
  amount: number;
  currency: string;
  method: PaymentMethod;
  state: PaymentState;
  /** Razorpay order, or null. */
  orderId: string | null;
  /** Razorpay payment ID or the UPI reference (UTR) the helper gave. */
  reference: string | null;
  createdAt: IsoDateTime;
}

export interface ProofRecord {
  incidentId: Ulid;
  userId: UserId;
  partner: PersonRef;
  category: ReportCategory;
  /** The S3 key while the video exists; null once it is deleted. */
  key: string | null;
  state: ProofState;
  uploadedAt: IsoDateTime;
  dueAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
  decidedBy: UserId | null;
  /** Approved by the 30-minute timer, not a manager. */
  auto: boolean;
  /** The delivery fee this earns once verified, fixed when the video is uploaded. */
  fee: number;
  currency: string;
  /** Why it needs a person; empty when a trusted partner's video passed at once (21 Dec). */
  reasons?: ProofReviewReason[];
  /** The request's area, so each manager sees only their own areas' videos. */
  areaId?: AreaId;
}

/** What a verified delivery earns, applied in the same transaction as the decision. */
export interface ProofCredit {
  fee: number;
  currency: string;
  coins: number;
  entryId: Ulid;
  /** The helper who paid for this request also earns coins. */
  helper: { userId: UserId; coins: number } | null;
}

export interface WalletEntryRecord {
  userId: UserId;
  entryId: Ulid;
  type: 'EARNED' | 'PAYOUT';
  amount: number;
  currency: string;
  at: IsoDateTime;
  incidentId: Ulid | null;
  payoutId: Ulid | null;
  state: PayoutState | null;
}

export interface PayoutRecord {
  payoutId: Ulid;
  /** Its line in the wallet history, updated with the decision. */
  entryId: Ulid;
  userId: UserId;
  person: PersonRef;
  upiId: string;
  amount: number;
  currency: string;
  state: PayoutState;
  requestedAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
  decidedBy: UserId | null;
}

export interface RedemptionRecord {
  redemptionId: Ulid;
  userId: UserId;
  person: PersonRef;
  giftId: GiftId;
  coins: number;
  state: RedemptionState;
  requestedAt: IsoDateTime;
  decidedAt: IsoDateTime | null;
  decidedBy: UserId | null;
}

export interface RewardsStore {
  // Payments
  getFunding(incidentId: Ulid): Promise<FundingRecord | null>;
  /**
   * Throws ALREADY_FUNDED if someone already pays. A PENDING payment older than
   * `pendingBefore` is abandoned and may be replaced.
   */
  createFunding(record: FundingRecord, pendingBefore: IsoDateTime): Promise<void>;
  /** PENDING → state, by its helper only. Throws INVALID_STATE otherwise. */
  completePayment(
    incidentId: Ulid,
    helperId: UserId,
    state: PaymentState,
    reference: string,
  ): Promise<void>;
  fundingsBy(helperId: UserId): Promise<FundingRecord[]>;

  // Delivery videos
  getProof(incidentId: Ulid, userId: UserId): Promise<ProofRecord | null>;
  /** Throws INVALID_STATE if this delivery already has a video. */
  createProof(record: ProofRecord): Promise<void>;
  pendingProofs(): Promise<ProofRecord[]>;
  proofsBy(userId: UserId): Promise<ProofRecord[]>;
  /** PENDING → VERIFIED (paying the credit) or REJECTED. Throws INVALID_STATE if decided. */
  decideProof(
    incidentId: Ulid,
    userId: UserId,
    decision: { approve: boolean; by: UserId | null; at: IsoDateTime; auto: boolean },
    credit: ProofCredit | null,
  ): Promise<ProofRecord>;

  // Wallet and payouts
  walletEntries(userId: UserId): Promise<WalletEntryRecord[]>;
  setUpiId(userId: UserId, upiId: string): Promise<void>;
  /** Moves the whole balance into a payout request. Throws NOTHING_TO_PAY_OUT if it changed. */
  requestPayout(record: PayoutRecord): Promise<void>;
  payouts(): Promise<PayoutRecord[]>;
  /** PENDING → PAID, or → REFUSED with the money back in the wallet. */
  decidePayout(payoutId: Ulid, paid: boolean, by: UserId, at: IsoDateTime): Promise<PayoutRecord>;

  // Gifts
  /** Takes the coins and files the claim together. Throws NOT_ENOUGH_COINS. */
  redeem(record: RedemptionRecord): Promise<void>;
  redemptions(): Promise<RedemptionRecord[]>;
  decide(
    redemptionId: Ulid,
    approve: boolean,
    by: UserId,
    at: IsoDateTime,
  ): Promise<RedemptionRecord>;
}
