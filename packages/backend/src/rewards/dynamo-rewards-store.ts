// DynamoDB RewardsStore (added 21 Dec): see rewards-store.ts for the items.
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
  type QueryCommandInput,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { DomainError, type PaymentState, type Ulid, type UserId } from '@frostlink/shared';
import { userKey } from '../users/dynamo-user-store.ts';
import type {
  FundingRecord,
  PayoutRecord,
  ProofCredit,
  ProofRecord,
  RedemptionRecord,
  RewardsStore,
  WalletEntryRecord,
} from './rewards-store.ts';

export interface RewardsTables {
  incidents: string;
  users: string;
}

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];
type FailureCode = 'INVALID_STATE' | 'NOT_ENOUGH_COINS' | 'NOTHING_TO_PAY_OUT';

const KEY_FIELDS = new Set(['pk', 'sk', 'personKey', 'personSort']);
const PENDING_PROOFS = 'PROOF#PENDING';

const fundingKey = (incidentId: Ulid) => ({ pk: `INC#${incidentId}`, sk: 'FUNDING' });
const proofKey = (incidentId: Ulid, userId: UserId) => ({
  pk: `INC#${incidentId}`,
  sk: `PROOF#${userId}`,
});
const walletKey = (userId: UserId, entryId: Ulid) => ({
  pk: `USER#${userId}`,
  sk: `WALLET#${entryId}`,
});
const redemptionKey = (redemptionId: Ulid) => ({ pk: 'REDEMPTIONS', sk: redemptionId });
const payoutKey = (payoutId: Ulid) => ({ pk: 'PAYOUTS', sk: payoutId });

// The item was written from a record of type T by this store, so reading it back as T is sound.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function strip<T>(item: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !KEY_FIELDS.has(key))) as T;
}

function conditionFailed(error: unknown): boolean {
  return (
    error instanceof TransactionCanceledException ||
    (error instanceof Error && error.name === 'ConditionalCheckFailedException')
  );
}

function walletEntryItem(entry: WalletEntryRecord): Record<string, unknown> {
  return { ...walletKey(entry.userId, entry.entryId), ...entry };
}

export class DynamoRewardsStore implements RewardsStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly tables: RewardsTables,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  private async read<T>(table: string, key: Record<string, string>): Promise<T | null> {
    const result = await this.db.send(
      new GetCommand({ TableName: table, Key: key, ConsistentRead: true }),
    );
    return result.Item ? strip<T>(result.Item) : null;
  }

  private async queryAll(input: QueryCommandInput): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const page = await this.db.send(new QueryCommand({ ...input, ExclusiveStartKey: start }));
      items.push(...(page.Items ?? []));
      start = page.LastEvaluatedKey;
    } while (start);
    return items;
  }

  private async transact(items: TransactItem[], code: FailureCode, message: string) {
    try {
      await this.db.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (conditionFailed(error)) throw new DomainError(code, message);
      throw error;
    }
  }

  // ---------------------------------------------------------------- payments

  getFunding(incidentId: Ulid) {
    return this.read<FundingRecord>(this.tables.incidents, fundingKey(incidentId));
  }

  async createFunding(record: FundingRecord, pendingBefore: string): Promise<void> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.tables.incidents,
          Item: {
            ...fundingKey(record.incidentId),
            personKey: `FUNDER#${record.helperId}`,
            personSort: record.createdAt,
            ...record,
          },
          // New, or replacing an abandoned payment that never finished.
          ConditionExpression:
            'attribute_not_exists(pk) OR (#state = :pending AND createdAt < :before)',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: { ':pending': 'PENDING', ':before': pendingBefore },
        }),
      );
    } catch (error) {
      if (conditionFailed(error)) {
        throw new DomainError('ALREADY_FUNDED', 'Someone already pays for this request');
      }
      throw error;
    }
  }

  async completePayment(
    incidentId: Ulid,
    helperId: UserId,
    state: PaymentState,
    reference: string,
  ): Promise<void> {
    try {
      await this.db.send(
        new UpdateCommand({
          TableName: this.tables.incidents,
          Key: fundingKey(incidentId),
          UpdateExpression: 'SET #state = :state, reference = :reference',
          ConditionExpression: 'helperId = :helper AND #state = :pending',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: {
            ':state': state,
            ':reference': reference,
            ':helper': helperId,
            ':pending': 'PENDING',
          },
        }),
      );
    } catch (error) {
      if (conditionFailed(error)) {
        throw new DomainError('INVALID_STATE', 'This payment is not waiting');
      }
      throw error;
    }
  }

  async fundingsBy(helperId: UserId): Promise<FundingRecord[]> {
    const items = await this.queryAll({
      TableName: this.tables.incidents,
      IndexName: 'byPerson',
      KeyConditionExpression: 'personKey = :key',
      ExpressionAttributeValues: { ':key': `FUNDER#${helperId}` },
    });
    return items.map((item) => strip<FundingRecord>(item));
  }

  // ---------------------------------------------------------------- delivery videos

  getProof(incidentId: Ulid, userId: UserId) {
    return this.read<ProofRecord>(this.tables.incidents, proofKey(incidentId, userId));
  }

  async createProof(record: ProofRecord): Promise<void> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.tables.incidents,
          Item: {
            ...proofKey(record.incidentId, record.userId),
            personKey: PENDING_PROOFS,
            personSort: record.uploadedAt,
            ...record,
          },
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
    } catch (error) {
      if (conditionFailed(error)) {
        throw new DomainError('INVALID_STATE', 'This delivery already has a video');
      }
      throw error;
    }
  }

  async pendingProofs(): Promise<ProofRecord[]> {
    const items = await this.queryAll({
      TableName: this.tables.incidents,
      IndexName: 'byPerson',
      KeyConditionExpression: 'personKey = :key',
      ExpressionAttributeValues: { ':key': PENDING_PROOFS },
    });
    return items.map((item) => strip<ProofRecord>(item));
  }

  async proofsBy(userId: UserId): Promise<ProofRecord[]> {
    const decided = await this.queryAll({
      TableName: this.tables.incidents,
      IndexName: 'byPerson',
      KeyConditionExpression: 'personKey = :key',
      ExpressionAttributeValues: { ':key': `PROOF#${userId}` },
    });
    const pending = (await this.pendingProofs()).filter((proof) => proof.userId === userId);
    return [...decided.map((item) => strip<ProofRecord>(item)), ...pending];
  }

  async decideProof(
    incidentId: Ulid,
    userId: UserId,
    decision: { approve: boolean; by: UserId | null; at: string; auto: boolean },
    credit: ProofCredit | null,
  ): Promise<ProofRecord> {
    const current = await this.getProof(incidentId, userId);
    if (!current) throw new DomainError('NOT_FOUND', 'No such delivery video');
    const next: ProofRecord = {
      ...current,
      state: decision.approve ? 'VERIFIED' : 'REJECTED',
      decidedAt: decision.at,
      decidedBy: decision.by,
      auto: decision.auto,
      key: null, // the video is deleted right after this
    };
    const items: TransactItem[] = [
      {
        Update: {
          TableName: this.tables.incidents,
          Key: proofKey(incidentId, userId),
          UpdateExpression:
            'SET #state = :state, decidedAt = :at, decidedBy = :by, auto = :auto, personKey = :pk, #key = :null',
          ConditionExpression: '#state = :pending',
          ExpressionAttributeNames: { '#state': 'state', '#key': 'key' },
          ExpressionAttributeValues: {
            ':state': next.state,
            ':at': decision.at,
            ':by': decision.by,
            ':auto': decision.auto,
            ':pk': `PROOF#${userId}`,
            ':pending': 'PENDING',
            ':null': null,
          },
        },
      },
    ];
    if (decision.approve && credit) {
      const helperIsPartner = credit.helper?.userId === userId;
      items.push(
        {
          Update: {
            TableName: this.tables.users,
            Key: userKey(userId),
            UpdateExpression:
              'ADD walletBalance :fee, coins :coins SET walletCurrency = if_not_exists(walletCurrency, :currency)',
            ExpressionAttributeValues: {
              ':fee': credit.fee,
              ':coins': credit.coins + (helperIsPartner ? (credit.helper?.coins ?? 0) : 0),
              ':currency': credit.currency,
            },
          },
        },
        {
          Put: {
            TableName: this.tables.users,
            Item: walletEntryItem({
              userId,
              entryId: credit.entryId,
              type: 'EARNED',
              amount: credit.fee,
              currency: credit.currency,
              at: decision.at,
              incidentId,
              payoutId: null,
              state: null,
            }),
          },
        },
      );
      if (credit.helper && !helperIsPartner) {
        items.push({
          Update: {
            TableName: this.tables.users,
            Key: userKey(credit.helper.userId),
            UpdateExpression: 'ADD coins :coins',
            ExpressionAttributeValues: { ':coins': credit.helper.coins },
          },
        });
      }
    }
    await this.transact(items, 'INVALID_STATE', 'This video was already checked');
    return next;
  }

  // ---------------------------------------------------------------- wallet and payouts

  async walletEntries(userId: UserId): Promise<WalletEntryRecord[]> {
    const items = await this.queryAll({
      TableName: this.tables.users,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
      ExpressionAttributeValues: { ':pk': `USER#${userId}`, ':prefix': 'WALLET#' },
      ScanIndexForward: false,
    });
    return items.map((item) => strip<WalletEntryRecord>(item));
  }

  async setUpiId(userId: UserId, upiId: string): Promise<void> {
    await this.db.send(
      new UpdateCommand({
        TableName: this.tables.users,
        Key: userKey(userId),
        UpdateExpression: 'SET upiId = :upi',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: { ':upi': upiId },
      }),
    );
  }

  async requestPayout(record: PayoutRecord): Promise<void> {
    await this.transact(
      [
        {
          Update: {
            TableName: this.tables.users,
            Key: userKey(record.userId),
            UpdateExpression: 'SET walletBalance = :zero',
            ConditionExpression: 'walletBalance = :amount',
            ExpressionAttributeValues: { ':zero': 0, ':amount': record.amount },
          },
        },
        {
          Put: { TableName: this.tables.users, Item: { ...payoutKey(record.payoutId), ...record } },
        },
        {
          Put: {
            TableName: this.tables.users,
            Item: walletEntryItem({
              userId: record.userId,
              entryId: record.entryId,
              type: 'PAYOUT',
              amount: record.amount,
              currency: record.currency,
              at: record.requestedAt,
              incidentId: null,
              payoutId: record.payoutId,
              state: 'PENDING',
            }),
          },
        },
      ],
      'NOTHING_TO_PAY_OUT',
      'The balance changed; try again',
    );
  }

  async payouts(): Promise<PayoutRecord[]> {
    const items = await this.queryAll({
      TableName: this.tables.users,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': 'PAYOUTS' },
      ScanIndexForward: false,
    });
    return items.map((item) => strip<PayoutRecord>(item));
  }

  async decidePayout(payoutId: Ulid, paid: boolean, by: UserId, at: string) {
    const current = await this.read<PayoutRecord>(this.tables.users, payoutKey(payoutId));
    if (!current) throw new DomainError('NOT_FOUND', 'No such payout');
    const next: PayoutRecord = {
      ...current,
      state: paid ? 'PAID' : 'REFUSED',
      decidedAt: at,
      decidedBy: by,
    };
    const items: TransactItem[] = [
      {
        Update: {
          TableName: this.tables.users,
          Key: payoutKey(payoutId),
          UpdateExpression: 'SET #state = :state, decidedAt = :at, decidedBy = :by',
          ConditionExpression: '#state = :pending',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: {
            ':state': next.state,
            ':at': at,
            ':by': by,
            ':pending': 'PENDING',
          },
        },
      },
      {
        Update: {
          TableName: this.tables.users,
          Key: walletKey(current.userId, current.entryId),
          UpdateExpression: 'SET #state = :state',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: { ':state': next.state },
        },
      },
    ];
    // Refusing puts the money back in the wallet, in the same transaction.
    if (!paid) {
      items.push({
        Update: {
          TableName: this.tables.users,
          Key: userKey(current.userId),
          UpdateExpression: 'ADD walletBalance :amount',
          ExpressionAttributeValues: { ':amount': current.amount },
        },
      });
    }
    await this.transact(items, 'INVALID_STATE', 'This payout was already decided');
    return next;
  }

  // ---------------------------------------------------------------- gifts

  async redeem(record: RedemptionRecord): Promise<void> {
    await this.transact(
      [
        {
          Update: {
            TableName: this.tables.users,
            Key: userKey(record.userId),
            UpdateExpression: 'SET coins = coins - :price',
            ConditionExpression: 'attribute_exists(coins) AND coins >= :price',
            ExpressionAttributeValues: { ':price': record.coins },
          },
        },
        {
          Put: {
            TableName: this.tables.users,
            Item: { ...redemptionKey(record.redemptionId), ...record },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ],
      'NOT_ENOUGH_COINS',
      'Not enough coins for this gift',
    );
  }

  async redemptions(): Promise<RedemptionRecord[]> {
    const items = await this.queryAll({
      TableName: this.tables.users,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: { ':pk': 'REDEMPTIONS' },
      ScanIndexForward: false,
    });
    return items.map((item) => strip<RedemptionRecord>(item));
  }

  async decide(redemptionId: Ulid, approve: boolean, by: UserId, at: string) {
    const record = await this.read<RedemptionRecord>(
      this.tables.users,
      redemptionKey(redemptionId),
    );
    if (!record) throw new DomainError('NOT_FOUND', 'No such gift request');
    const next: RedemptionRecord = {
      ...record,
      state: approve ? 'APPROVED' : 'REJECTED',
      decidedAt: at,
      decidedBy: by,
    };
    const items: TransactItem[] = [
      {
        Update: {
          TableName: this.tables.users,
          Key: redemptionKey(redemptionId),
          UpdateExpression: 'SET #state = :next, decidedAt = :at, decidedBy = :by',
          ConditionExpression: '#state = :pending',
          ExpressionAttributeNames: { '#state': 'state' },
          ExpressionAttributeValues: {
            ':next': next.state,
            ':at': at,
            ':by': by,
            ':pending': 'PENDING',
          },
        },
      },
    ];
    // Refusing gives the coins back, in the same transaction as the decision.
    if (!approve) {
      items.push({
        Update: {
          TableName: this.tables.users,
          Key: userKey(record.userId),
          UpdateExpression: 'ADD coins :coins',
          ExpressionAttributeValues: { ':coins': record.coins },
        },
      });
    }
    await this.transact(items, 'INVALID_STATE', 'This gift request was already decided');
    return next;
  }
}
