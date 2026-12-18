// DynamoDB implementation of UserStore (Users table). Owner: P1.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { UserId } from '@frostlink/shared';
import { newUserRecord, type UserRecord, type UserStore } from './user-record.ts';

const PROFILE_SK = 'PROFILE';

export function userKey(userId: UserId): { pk: string; sk: string } {
  return { pk: `USER#${userId}`, sk: PROFILE_SK };
}

/**
 * Stored item for a record. Null fields are left out: several of them are GSI keys
 * (applicationAreaId, onDutyUntil), and DynamoDB refuses a NULL where a key must be a string.
 * Leaving them out also keeps the byAreaDuty index sparse (VOL-2).
 */
export function toUserItem(record: UserRecord): Record<string, unknown> {
  const item: Record<string, unknown> = { ...userKey(record.userId) };
  for (const [key, value] of Object.entries(record)) {
    if (value !== null) item[key] = value;
  }
  return item;
}

/** Record for a stored item; missing fields get their defaults back. */
export function fromUserItem(item: Record<string, unknown>): UserRecord {
  const stored = { ...item };
  delete stored.pk;
  delete stored.sk;
  const defaults = newUserRecord(String(stored.userId), String(stored.email), new Date(0));
  return { ...defaults, ...stored };
}

export class DynamoUserStore implements UserStore {
  private readonly documentClient: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.documentClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async get(userId: UserId): Promise<UserRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({ TableName: this.tableName, Key: userKey(userId), ConsistentRead: true }),
    );
    return result.Item ? fromUserItem(result.Item) : null;
  }

  async createIfMissing(record: UserRecord): Promise<UserRecord> {
    try {
      await this.documentClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: toUserItem(record),
          ConditionExpression: 'attribute_not_exists(pk)',
        }),
      );
      return record;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) {
        const existing = await this.get(record.userId);
        if (existing) return existing;
      }
      throw error;
    }
  }
}
