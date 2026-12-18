// The Inbox table: pk USER#<sub>, sk <event ULID> (design §5.2). Owner: P3.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { InboxEntry, InboxQuery, Page, UserId } from '@frostlink/shared';
import type { InboxStore } from '../domain/ports.ts';

const inboxPk = (userId: UserId): string => `USER#${userId}`;

function fromInboxItem(item: Record<string, unknown>): InboxEntry {
  return {
    eventId: String(item.sk),
    eventType: String(item.eventType),
    template: item.template as InboxEntry['template'],
    params: item.params ?? {},
    incidentId: typeof item.incidentId === 'string' ? item.incidentId : null,
    createdAt: String(item.createdAt),
  };
}

export class DynamoInboxStore implements InboxStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async saveIfNew(userId: UserId, entry: InboxEntry): Promise<boolean> {
    try {
      await this.db.send(
        new PutCommand({
          TableName: this.tableName,
          Item: {
            pk: inboxPk(userId),
            sk: entry.eventId,
            eventType: entry.eventType,
            template: entry.template,
            params: entry.params,
            ...(entry.incidentId ? { incidentId: entry.incidentId } : {}),
            createdAt: entry.createdAt,
          },
          // One entry per event per user, however often the event is replayed (NOT-5).
          ConditionExpression: 'attribute_not_exists(sk)',
        }),
      );
      return true;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return false;
      throw error;
    }
  }

  async list(userId: UserId, query: InboxQuery): Promise<Page<InboxEntry>> {
    // The cursor is the last event ID of the previous page; the domain has checked it is a ULID.
    // Only the sort key comes from the caller, so nobody can page into another user's inbox.
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: query.after ? 'pk = :pk AND sk > :after' : 'pk = :pk',
        ExpressionAttributeValues: {
          ':pk': inboxPk(userId),
          ...(query.after ? { ':after': query.after } : {}),
        },
        ScanIndexForward: false,
        Limit: query.limit,
        ...(query.cursor ? { ExclusiveStartKey: { pk: inboxPk(userId), sk: query.cursor } } : {}),
      }),
    );
    const items = (result.Items ?? []).map(fromInboxItem);
    const lastSk: unknown = result.LastEvaluatedKey?.sk;
    return { items, nextCursor: typeof lastSk === 'string' ? lastSk : null };
  }
}
