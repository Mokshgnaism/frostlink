// Tickets and live connections in the Connections table (design §5.2). Owner: P3.
//
// Items:
//   pk TICKET#<sha256 of ticket>  sk TICKET         userId, expiresAt  (single use, TTL 60 s)
//   pk USER#<sub>                 sk CONN#<connId>  connectionId, openedAt, expiresAt (TTL 2 h)
//   pk CONN#<connId>              sk CONN           userId, expiresAt  ($disconnect knows only the id)
// expiresAt is epoch seconds, the table's TTL attribute. TTL deletion can lag, so reads also
// compare it with now.
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { UserId } from '@frostlink/shared';
import type { ConnectionStore, LiveConnection, TicketStore } from '../domain/ports.ts';

const TICKET_SK = 'TICKET';
const CONN_SK = 'CONN';

export const ticketKey = (ticketHash: string) => ({ pk: `TICKET#${ticketHash}`, sk: TICKET_SK });
export const userConnectionKey = (userId: UserId, connectionId: string) => ({
  pk: `USER#${userId}`,
  sk: `CONN#${connectionId}`,
});
export const connectionKey = (connectionId: string) => ({
  pk: `CONN#${connectionId}`,
  sk: CONN_SK,
});

const epochSeconds = (date: Date): number => Math.floor(date.getTime() / 1000);

export class DynamoConnectionStore implements TicketStore, ConnectionStore {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async saveTicket(ticketHash: string, userId: UserId, expiresAt: Date): Promise<void> {
    await this.db.send(
      new PutCommand({
        TableName: this.tableName,
        Item: { ...ticketKey(ticketHash), userId, expiresAt: epochSeconds(expiresAt) },
        ConditionExpression: 'attribute_not_exists(pk)',
      }),
    );
  }

  async takeTicket(ticketHash: string, now: Date): Promise<UserId | null> {
    try {
      // One conditional delete: two connects racing with one ticket cannot both win.
      const result = await this.db.send(
        new DeleteCommand({
          TableName: this.tableName,
          Key: ticketKey(ticketHash),
          ConditionExpression: 'attribute_exists(pk) AND expiresAt > :now',
          ExpressionAttributeValues: { ':now': epochSeconds(now) },
          ReturnValues: 'ALL_OLD',
        }),
      );
      const userId: unknown = result.Attributes?.userId;
      return typeof userId === 'string' ? userId : null;
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return null;
      throw error;
    }
  }

  async saveConnection(connection: LiveConnection): Promise<void> {
    const expiresAt = epochSeconds(connection.expiresAt);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                ...userConnectionKey(connection.userId, connection.connectionId),
                connectionId: connection.connectionId,
                openedAt: connection.openedAt.toISOString(),
                expiresAt,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                ...connectionKey(connection.connectionId),
                userId: connection.userId,
                expiresAt,
              },
            },
          },
        ],
      }),
    );
  }

  async findUserOf(connectionId: string): Promise<UserId | null> {
    const result = await this.db.send(
      new GetCommand({ TableName: this.tableName, Key: connectionKey(connectionId) }),
    );
    const userId: unknown = result.Item?.userId;
    return typeof userId === 'string' ? userId : null;
  }

  async deleteConnection(userId: UserId, connectionId: string): Promise<void> {
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          { Delete: { TableName: this.tableName, Key: userConnectionKey(userId, connectionId) } },
          { Delete: { TableName: this.tableName, Key: connectionKey(connectionId) } },
        ],
      }),
    );
  }

  async listConnectionIds(userId: UserId, now: Date): Promise<string[]> {
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :conn)',
        FilterExpression: 'expiresAt > :now',
        ExpressionAttributeValues: {
          ':pk': `USER#${userId}`,
          ':conn': 'CONN#',
          ':now': epochSeconds(now),
        },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? [])
      .map((item): unknown => item.connectionId)
      .filter((id): id is string => typeof id === 'string');
  }
}
