// In-memory RewardsStore for domain tests. Coins and wallet balances live in plain maps; the
// same conditions as DynamoDB decide what is allowed.
import { DomainError, type PaymentState, type Ulid, type UserId } from '@frostlink/shared';
import type {
  FundingRecord,
  PayoutRecord,
  ProofCredit,
  ProofRecord,
  RedemptionRecord,
  RewardsStore,
  WalletEntryRecord,
} from './rewards-store.ts';

const proofId = (incidentId: Ulid, userId: UserId) => `${incidentId}/${userId}`;

export class InMemoryRewardsStore implements RewardsStore {
  readonly fundings = new Map<Ulid, FundingRecord>();
  readonly proofs = new Map<string, ProofRecord>();
  readonly entries: WalletEntryRecord[] = [];
  readonly payoutRecords = new Map<Ulid, PayoutRecord>();
  readonly claims = new Map<Ulid, RedemptionRecord>();
  readonly coins = new Map<UserId, number>();
  readonly wallets = new Map<UserId, number>();
  readonly upiIds = new Map<UserId, string>();

  private add(map: Map<UserId, number>, userId: UserId, amount: number) {
    map.set(userId, (map.get(userId) ?? 0) + amount);
  }

  getFunding(incidentId: Ulid) {
    const found = this.fundings.get(incidentId);
    return Promise.resolve(found ? { ...found } : null);
  }

  createFunding(record: FundingRecord, pendingBefore: string) {
    const existing = this.fundings.get(record.incidentId);
    if (existing && !(existing.state === 'PENDING' && existing.createdAt < pendingBefore)) {
      return Promise.reject(new DomainError('ALREADY_FUNDED', 'Someone already pays'));
    }
    this.fundings.set(record.incidentId, { ...record });
    return Promise.resolve();
  }

  completePayment(incidentId: Ulid, helperId: UserId, state: PaymentState, reference: string) {
    const found = this.fundings.get(incidentId);
    if (found?.helperId !== helperId || found.state !== 'PENDING') {
      return Promise.reject(new DomainError('INVALID_STATE', 'Not waiting'));
    }
    found.state = state;
    found.reference = reference;
    return Promise.resolve();
  }

  fundingsBy(helperId: UserId) {
    return Promise.resolve(
      [...this.fundings.values()].filter((item) => item.helperId === helperId),
    );
  }

  getProof(incidentId: Ulid, userId: UserId) {
    const found = this.proofs.get(proofId(incidentId, userId));
    return Promise.resolve(found ? { ...found } : null);
  }

  createProof(record: ProofRecord) {
    const id = proofId(record.incidentId, record.userId);
    if (this.proofs.has(id)) {
      return Promise.reject(new DomainError('INVALID_STATE', 'Already has a video'));
    }
    this.proofs.set(id, { ...record });
    return Promise.resolve();
  }

  pendingProofs() {
    return Promise.resolve([...this.proofs.values()].filter((proof) => proof.state === 'PENDING'));
  }

  proofsBy(userId: UserId) {
    return Promise.resolve([...this.proofs.values()].filter((proof) => proof.userId === userId));
  }

  decideProof(
    incidentId: Ulid,
    userId: UserId,
    decision: { approve: boolean; by: UserId | null; at: string; auto: boolean },
    credit: ProofCredit | null,
  ) {
    const id = proofId(incidentId, userId);
    const found = this.proofs.get(id);
    if (!found) return Promise.reject(new DomainError('NOT_FOUND', 'No such video'));
    if (found.state !== 'PENDING') {
      return Promise.reject(new DomainError('INVALID_STATE', 'Already checked'));
    }
    const next: ProofRecord = {
      ...found,
      state: decision.approve ? 'VERIFIED' : 'REJECTED',
      decidedAt: decision.at,
      decidedBy: decision.by,
      auto: decision.auto,
      key: null,
    };
    this.proofs.set(id, next);
    if (decision.approve && credit) {
      this.add(this.wallets, userId, credit.fee);
      this.add(this.coins, userId, credit.coins);
      if (credit.helper) this.add(this.coins, credit.helper.userId, credit.helper.coins);
      this.entries.push({
        userId,
        entryId: credit.entryId,
        type: 'EARNED',
        amount: credit.fee,
        currency: credit.currency,
        at: decision.at,
        incidentId,
        payoutId: null,
        state: null,
      });
    }
    return Promise.resolve(next);
  }

  walletEntries(userId: UserId) {
    return Promise.resolve(this.entries.filter((entry) => entry.userId === userId).reverse());
  }

  setUpiId(userId: UserId, upiId: string) {
    this.upiIds.set(userId, upiId);
    return Promise.resolve();
  }

  requestPayout(record: PayoutRecord) {
    if ((this.wallets.get(record.userId) ?? 0) !== record.amount) {
      return Promise.reject(new DomainError('NOTHING_TO_PAY_OUT', 'Balance changed'));
    }
    this.wallets.set(record.userId, 0);
    this.payoutRecords.set(record.payoutId, { ...record });
    this.entries.push({
      userId: record.userId,
      entryId: record.entryId,
      type: 'PAYOUT',
      amount: record.amount,
      currency: record.currency,
      at: record.requestedAt,
      incidentId: null,
      payoutId: record.payoutId,
      state: 'PENDING',
    });
    return Promise.resolve();
  }

  payouts() {
    return Promise.resolve([...this.payoutRecords.values()].reverse());
  }

  decidePayout(payoutId: Ulid, paid: boolean, by: UserId, at: string) {
    const found = this.payoutRecords.get(payoutId);
    if (!found) return Promise.reject(new DomainError('NOT_FOUND', 'No such payout'));
    if (found.state !== 'PENDING') {
      return Promise.reject(new DomainError('INVALID_STATE', 'Already decided'));
    }
    const next: PayoutRecord = {
      ...found,
      state: paid ? 'PAID' : 'REFUSED',
      decidedAt: at,
      decidedBy: by,
    };
    this.payoutRecords.set(payoutId, next);
    const entry = this.entries.find((candidate) => candidate.entryId === found.entryId);
    if (entry) entry.state = next.state;
    if (!paid) this.add(this.wallets, found.userId, found.amount);
    return Promise.resolve(next);
  }

  redeem(record: RedemptionRecord) {
    const balance = this.coins.get(record.userId) ?? 0;
    if (balance < record.coins) {
      return Promise.reject(new DomainError('NOT_ENOUGH_COINS', 'Not enough coins'));
    }
    this.coins.set(record.userId, balance - record.coins);
    this.claims.set(record.redemptionId, { ...record });
    return Promise.resolve();
  }

  redemptions() {
    return Promise.resolve(
      [...this.claims.values()].sort((a, b) => b.redemptionId.localeCompare(a.redemptionId)),
    );
  }

  decide(redemptionId: Ulid, approve: boolean, by: UserId, at: string) {
    const found = this.claims.get(redemptionId);
    if (!found) return Promise.reject(new DomainError('NOT_FOUND', 'No such gift request'));
    if (found.state !== 'PENDING') {
      return Promise.reject(new DomainError('INVALID_STATE', 'Already decided'));
    }
    const next: RedemptionRecord = {
      ...found,
      state: approve ? 'APPROVED' : 'REJECTED',
      decidedAt: at,
      decidedBy: by,
    };
    this.claims.set(redemptionId, next);
    if (!approve) this.add(this.coins, found.userId, found.coins);
    return Promise.resolve(next);
  }
}
