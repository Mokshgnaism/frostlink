// DynamoDB implementation of UserStore and UserDirectory (Users table). Owner: P1.
import {
  ConditionalCheckFailedException,
  DynamoDBClient,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import {
  DomainError,
  HOME_CELL_PRECISION,
  geohashEncode,
  geohashesCovering,
  haversineMetres,
  type AreaId,
  type LatLng,
  type UserId,
  type VolunteerListStatus,
} from '@frostlink/shared';
import { areaKey } from '../areas/dynamo-area-store.ts';
import type { ResidentDirectory } from './resident-directory.ts';
import type { UserDirectory, VolunteerPage } from './user-directory.ts';
import {
  FIELDS_WRITTEN_ELSEWHERE,
  newUserRecord,
  type UserChange,
  type UserHistoryItem,
  type UserRecord,
  type UserStore,
} from './user-record.ts';

const PROFILE_SK = 'PROFILE';
const USER_PREFIX = 'USER#';

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export function userKey(userId: UserId): { pk: string; sk: string } {
  return { pk: `${USER_PREFIX}${userId}`, sk: PROFILE_SK };
}

/**
 * Sort key of the byAreaStatus GSI: `<status>#<submittedAt>`, or `SUSPENDED#…` for a suspended
 * volunteer. Null (so the user is not in the index) for people who have not applied.
 */
export function volunteerListKey(record: UserRecord): string | null {
  if (record.volunteerStatus === 'NOT_APPLIED' || !record.applicationAreaId) return null;
  const status: VolunteerListStatus = record.suspended ? 'SUSPENDED' : record.volunteerStatus;
  return `${status}#${record.applicationSubmittedAt ?? record.createdAt}`;
}

/** Partition key of the sparse byHomeCell GSI: the home's geohash cell, or null (HOM-1). */
export function homeCell(record: UserRecord): string | null {
  return record.home ? geohashEncode(record.home, HOME_CELL_PRECISION) : null;
}

/** Attributes stored only for an index, computed from the record. */
function derivedAttributes(record: UserRecord): Record<string, string | null> {
  return { statusSubmittedAt: volunteerListKey(record), homeCell: homeCell(record) };
}

/**
 * Stored item for a record. Null fields are left out: several of them are GSI keys
 * (applicationAreaId, onDutyUntil, dutyArea), and DynamoDB refuses a NULL where a key must be a
 * string. Leaving them out also keeps the byAreaDuty index sparse (VOL-2).
 */
export function toUserItem(record: UserRecord): Record<string, unknown> {
  const item: Record<string, unknown> = { ...userKey(record.userId) };
  for (const [key, value] of Object.entries({ ...record, ...derivedAttributes(record) })) {
    if (value !== null) item[key] = value;
  }
  return item;
}

/** Record for a stored item; missing fields get their defaults back. */
export function fromUserItem(item: Record<string, unknown>): UserRecord {
  const defaults = newUserRecord(String(item.userId), String(item.email), new Date(0));
  const record: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (key in item) record[key] = item[key];
  }
  return record as unknown as UserRecord;
}

const SKIPPED_ON_SAVE = new Set<string>(['userId', 'version', ...FIELDS_WRITTEN_ELSEWHERE]);

/** The profile update of a save: P1's fields only, guarded by the version read earlier. */
export function profileUpdate(
  tableName: string,
  change: UserChange,
): TransactItem & { Update: object } {
  const names: Record<string, string> = { '#version': 'version' };
  const values: Record<string, unknown> = {
    ':expected': change.previous.version,
    ':next': change.previous.version + 1,
  };
  const sets: string[] = ['#version = :next'];
  const removes: string[] = [];

  const fields = { ...change.next, ...derivedAttributes(change.next) } as Record<string, unknown>;
  for (const [key, value] of Object.entries(fields)) {
    if (SKIPPED_ON_SAVE.has(key)) continue;
    names[`#${key}`] = key;
    if (value === null) {
      removes.push(`#${key}`);
    } else {
      values[`:${key}`] = value;
      sets.push(`#${key} = :${key}`);
    }
  }

  return {
    Update: {
      TableName: tableName,
      Key: userKey(change.next.userId),
      UpdateExpression: `SET ${sets.join(', ')}${removes.length ? ` REMOVE ${removes.join(', ')}` : ''}`,
      ConditionExpression: '#version = :expected',
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
    },
  };
}

function encodeCursor(key: Record<string, unknown> | undefined): string | null {
  return key ? Buffer.from(JSON.stringify(key)).toString('base64url') : null;
}

function decodeCursor(cursor: string | undefined): Record<string, unknown> | undefined {
  if (!cursor) return undefined;
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new DomainError('VALIDATION_FAILED', 'Unknown cursor', { field: 'query.cursor' });
  }
}

export class DynamoUserStore implements UserStore, UserDirectory, ResidentDirectory {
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

  async save(change: UserChange): Promise<UserRecord> {
    const items: TransactItem[] = [profileUpdate(this.tableName, change)];
    for (const history of change.history ?? []) {
      items.push({
        Put: {
          TableName: this.tableName,
          Item: { pk: `${USER_PREFIX}${change.next.userId}`, sk: history.sk, ...history.data },
          ConditionExpression: 'attribute_not_exists(sk)',
        },
      });
    }
    for (const area of change.areaManagers ?? []) {
      items.push({
        Update: {
          TableName: this.tableName,
          Key: areaKey(area.areaId),
          UpdateExpression:
            area.group === null ? 'REMOVE managers.#userId' : 'SET managers.#userId = :group',
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeNames: { '#userId': area.userId },
          ...(area.group === null ? {} : { ExpressionAttributeValues: { ':group': area.group } }),
        },
      });
    }

    try {
      await this.documentClient.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const reasons = error.CancellationReasons ?? [];
        const areaFailed = reasons
          .slice(1 + (change.history?.length ?? 0))
          .some((reason) => reason.Code === 'ConditionalCheckFailed');
        if (areaFailed) throw new DomainError('AREA_NOT_FOUND', 'No such area');
        throw new DomainError('CONFLICT', 'Someone else changed this user; reload and retry');
      }
      throw error;
    }
    return { ...change.next, version: change.previous.version + 1 };
  }

  async findIdByEmail(email: string): Promise<UserId | null> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'byEmail',
        KeyConditionExpression: 'email = :email',
        ExpressionAttributeValues: { ':email': email.toLowerCase() },
        Limit: 5,
      }),
    );
    const profile = (result.Items ?? []).find((item) => item.sk === PROFILE_SK);
    return profile ? String(profile.pk).slice(USER_PREFIX.length) : null;
  }

  async listVolunteers(
    areaId: AreaId,
    status: VolunteerListStatus | undefined,
    limit: number,
    cursor: string | undefined,
  ): Promise<VolunteerPage> {
    const startKey = decodeCursor(cursor);
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'byAreaStatus',
        KeyConditionExpression: status
          ? 'applicationAreaId = :area AND begins_with(statusSubmittedAt, :status)'
          : 'applicationAreaId = :area',
        ExpressionAttributeValues: {
          ':area': areaId,
          ...(status ? { ':status': `${status}#` } : {}),
        },
        Limit: limit,
        ...(startKey ? { ExclusiveStartKey: startKey } : {}),
      }),
    );
    return {
      items: (result.Items ?? []).map(fromUserItem),
      nextCursor: encodeCursor(result.LastEvaluatedKey),
    };
  }

  async history(userId: UserId): Promise<UserHistoryItem[]> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': `${USER_PREFIX}${userId}` },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? [])
      .filter((item) => item.sk !== PROFILE_SK)
      .map((item) => {
        const data: Record<string, unknown> = { ...item };
        delete data.pk;
        delete data.sk;
        return { sk: String(item.sk), data };
      });
  }

  async getMany(userIds: UserId[]): Promise<UserRecord[]> {
    const unique = [...new Set(userIds)];
    const found: UserRecord[] = [];
    for (let start = 0; start < unique.length; start += 100) {
      let keys: Record<string, unknown>[] = unique.slice(start, start + 100).map(userKey);
      // Retry unprocessed keys a few times; the pilot has a handful of managers.
      for (let attempt = 0; attempt < 3 && keys.length > 0; attempt += 1) {
        const result = await this.documentClient.send(
          new BatchGetCommand({ RequestItems: { [this.tableName]: { Keys: keys } } }),
        );
        found.push(...(result.Responses?.[this.tableName] ?? []).map(fromUserItem));
        keys = result.UnprocessedKeys?.[this.tableName]?.Keys ?? [];
      }
    }
    return found;
  }

  async residentsNear(point: LatLng, radiusM: number): Promise<UserId[]> {
    const cells = geohashesCovering(point, radiusM, HOME_CELL_PRECISION);
    const found: { userId: UserId; distance: number }[] = [];
    for (const cell of cells) {
      let startKey: Record<string, unknown> | undefined;
      do {
        const result = await this.documentClient.send(
          new QueryCommand({
            TableName: this.tableName,
            IndexName: 'byHomeCell',
            KeyConditionExpression: 'homeCell = :cell',
            ExpressionAttributeValues: { ':cell': cell },
            ...(startKey ? { ExclusiveStartKey: startKey } : {}),
          }),
        );
        for (const item of result.Items ?? []) {
          const home = item.home as LatLng | undefined;
          if (!home) continue;
          const distance = haversineMetres(point, home);
          if (distance <= radiusM) found.push({ userId: String(item.userId), distance });
        }
        startKey = result.LastEvaluatedKey;
      } while (startKey);
    }
    return found.sort((a, b) => a.distance - b.distance).map((entry) => entry.userId);
  }
}
