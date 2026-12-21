// Who is on duty in an area right now (VOL-2), read from the Users table's sparse byAreaDuty
// index (design §6.3, step 1). The search filters this list in memory: pilot scale, one area.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { AreaId } from '@frostlink/shared';
import { fromUserItem } from '../users/dynamo-user-store.ts';
import type { InMemoryUserStore } from '../users/in-memory-user-store.ts';
import type { UserRecord } from '../users/user-record.ts';

export interface VolunteerPool {
  /** Volunteers whose duty in this area has not ended yet. */
  onDutyIn(areaId: AreaId, now: Date): Promise<UserRecord[]>;
  /**
   * Volunteers on duty in any of these duty cells (21 Dec: matching works anywhere). The
   * index key is the same `dutyArea` attribute, now holding a cell key such as `CELL#tuv3`.
   */
  onDutyInCells(cellKeys: readonly string[], now: Date): Promise<UserRecord[]>;
}

export class DynamoVolunteerPool implements VolunteerPool {
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly usersTable: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client);
  }

  async onDutyIn(areaId: AreaId, now: Date): Promise<UserRecord[]> {
    const users: UserRecord[] = [];
    let startKey: Record<string, unknown> | undefined;
    do {
      const result = await this.db.send(
        new QueryCommand({
          TableName: this.usersTable,
          IndexName: 'byAreaDuty',
          KeyConditionExpression: 'dutyArea = :area AND onDutyUntil > :now',
          ExpressionAttributeValues: { ':area': areaId, ':now': now.toISOString() },
          ExclusiveStartKey: startKey,
        }),
      );
      users.push(...(result.Items ?? []).map((item) => fromUserItem(item)));
      startKey = result.LastEvaluatedKey;
    } while (startKey);
    return users;
  }

  async onDutyInCells(cellKeys: readonly string[], now: Date): Promise<UserRecord[]> {
    const lists = await Promise.all(cellKeys.map((key) => this.onDutyIn(key, now)));
    return lists.flat();
  }
}

/** In-memory pool over an InMemoryUserStore, for tests. */
export class InMemoryVolunteerPool implements VolunteerPool {
  constructor(private readonly users: InMemoryUserStore) {}

  onDutyIn(areaId: AreaId, now: Date): Promise<UserRecord[]> {
    return Promise.resolve(
      [...this.users.users.values()]
        .filter(
          (user) =>
            user.dutyArea === areaId &&
            user.onDutyUntil !== null &&
            user.onDutyUntil > now.toISOString(),
        )
        .map((user) => structuredClone(user)),
    );
  }

  async onDutyInCells(cellKeys: readonly string[], now: Date): Promise<UserRecord[]> {
    const lists = await Promise.all(cellKeys.map((key) => this.onDutyIn(key, now)));
    return lists.flat();
  }
}
