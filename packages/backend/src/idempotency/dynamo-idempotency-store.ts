// DynamoDB implementation of IdempotencyStore. Table: pk `id`, TTL attribute `expiresAt`.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type { HttpResponse } from '../http/responses.ts';
import type { IdempotencyRecord, IdempotencyStore } from './idempotency-store.ts';

function fromItem(item: Record<string, unknown>): IdempotencyRecord {
  return {
    id: String(item.id),
    requestHash: String(item.requestHash),
    status: item.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
    ...(typeof item.response === 'string'
      ? { response: JSON.parse(item.response) as HttpResponse }
      : {}),
    lockedUntil: Number(item.lockedUntil),
    expiresAt: Number(item.expiresAt),
  };
}

export class DynamoIdempotencyStore implements IdempotencyStore {
  private readonly documentClient: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.documentClient = DynamoDBDocumentClient.from(client);
  }

  async claim(record: IdempotencyRecord, nowSeconds: number): Promise<IdempotencyRecord | null> {
    // Same rule as isClaimable(): free, expired, or a stale lock on the same request.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await this.documentClient.send(
          new PutCommand({
            TableName: this.tableName,
            Item: record,
            ConditionExpression:
              'attribute_not_exists(id) OR expiresAt <= :now OR ' +
              '(#status = :inProgress AND lockedUntil <= :now AND requestHash = :hash)',
            ExpressionAttributeNames: { '#status': 'status' },
            ExpressionAttributeValues: {
              ':now': nowSeconds,
              ':inProgress': 'IN_PROGRESS',
              ':hash': record.requestHash,
            },
          }),
        );
        return null;
      } catch (error) {
        if (!(error instanceof ConditionalCheckFailedException)) throw error;
      }
      const existing = await this.documentClient.send(
        new GetCommand({ TableName: this.tableName, Key: { id: record.id }, ConsistentRead: true }),
      );
      // Released between our Put and Get: try the claim once more.
      if (existing.Item) return fromItem(existing.Item);
    }
    throw new Error('Could not claim the idempotency key');
  }

  async complete(id: string, response: HttpResponse): Promise<void> {
    await this.documentClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { id },
        UpdateExpression: 'SET #status = :completed, #response = :response',
        ConditionExpression: 'attribute_exists(id)',
        ExpressionAttributeNames: { '#status': 'status', '#response': 'response' },
        ExpressionAttributeValues: {
          ':completed': 'COMPLETED',
          ':response': JSON.stringify(response),
        },
      }),
    );
  }

  async release(id: string): Promise<void> {
    try {
      await this.documentClient.send(
        new DeleteCommand({
          TableName: this.tableName,
          Key: { id },
          ConditionExpression: '#status = :inProgress',
          ExpressionAttributeNames: { '#status': 'status' },
          ExpressionAttributeValues: { ':inProgress': 'IN_PROGRESS' },
        }),
      );
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }
}
