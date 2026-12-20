// Storage for DigiLocker verification (21 Dec), in the Users table:
//   USER#<id> / IDV#<state>     a sign-in in progress (PKCE verifier), used once, 10 minutes
//   IDV_OWNER / <sha256 of DigiLocker ID>   which FrostLink account a DigiLocker account verified
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import type { UserId } from '@frostlink/shared';
import { userKey } from '../users/dynamo-user-store.ts';
import type { UserRecord } from '../users/user-record.ts';

export interface PendingVerification {
  userId: UserId;
  state: string;
  verifier: string;
  createdAt: string;
}

export interface IdentityStore {
  putPending(pending: PendingVerification): Promise<void>;
  /** Reads and deletes it, so a code can't be used twice. */
  takePending(userId: UserId, state: string): Promise<PendingVerification | null>;
  /** True if this DigiLocker account is now (or already was) tied to this user only. */
  claimOwner(ownerHash: string, userId: UserId): Promise<boolean>;
  setIdentity(userId: UserId, identity: NonNullable<UserRecord['identity']>): Promise<void>;
}

const pendingKey = (userId: UserId, state: string) => ({
  pk: `USER#${userId}`,
  sk: `IDV#${state}`,
});

export class DynamoIdentityStore implements IdentityStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly table: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async putPending(pending: PendingVerification) {
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: { ...pendingKey(pending.userId, pending.state), ...pending },
      }),
    );
  }

  async takePending(userId: UserId, state: string) {
    const key = pendingKey(userId, state);
    const found = await this.db.send(
      new GetCommand({ TableName: this.table, Key: key, ConsistentRead: true }),
    );
    if (!found.Item) return null;
    await this.db.send(new DeleteCommand({ TableName: this.table, Key: key }));
    return {
      userId,
      state,
      verifier: String(found.Item.verifier),
      createdAt: String(found.Item.createdAt),
    };
  }

  async claimOwner(ownerHash: string, userId: UserId) {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: { pk: 'IDV_OWNER', sk: ownerHash, userId },
          ConditionExpression: 'attribute_not_exists(pk) OR userId = :user',
          ExpressionAttributeValues: { ':user': userId },
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof Error && error.name === 'ConditionalCheckFailedException') return false;
      throw error;
    }
  }

  async setIdentity(userId: UserId, identity: NonNullable<UserRecord['identity']>) {
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: userKey(userId),
        UpdateExpression: 'SET #identity = :identity',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeNames: { '#identity': 'identity' },
        ExpressionAttributeValues: { ':identity': identity },
      }),
    );
  }
}

/** For tests. */
export class InMemoryIdentityStore implements IdentityStore {
  readonly pending = new Map<string, PendingVerification>();
  readonly owners = new Map<string, UserId>();
  readonly identities = new Map<UserId, NonNullable<UserRecord['identity']>>();

  putPending(pending: PendingVerification) {
    this.pending.set(`${pending.userId}/${pending.state}`, pending);
    return Promise.resolve();
  }

  takePending(userId: UserId, state: string) {
    const key = `${userId}/${state}`;
    const found = this.pending.get(key) ?? null;
    this.pending.delete(key);
    return Promise.resolve(found);
  }

  claimOwner(ownerHash: string, userId: UserId) {
    const owner = this.owners.get(ownerHash);
    if (owner && owner !== userId) return Promise.resolve(false);
    this.owners.set(ownerHash, userId);
    return Promise.resolve(true);
  }

  setIdentity(userId: UserId, identity: NonNullable<UserRecord['identity']>) {
    this.identities.set(userId, identity);
    return Promise.resolve();
  }
}
