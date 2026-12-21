// DynamoDB IncidentStore (design §5.1). Tables and items:
//   Incidents        pk=INC#<id>  sk=META               GSIs byArea (areaKey, updatedAt),
//                                                       byPerson (personKey=REPORTER#<user>)
//                    pk=INC#<id>  sk=PLACE#<userId>
//                    pk=INC#<id>  sk=OFFER#<userId>     byPerson (personKey=OFFER#<user>)
//   Events           pk=INC#<id>  sk=<event ULID>       stream on: the outbox (NOT-1)
//   SecureLocations  pk=INC#<id>                        exact point; only intake (put) and the
//                                                       location function (read) may touch it
//   AccessLog        pk=INC#<id>  sk=<iso>#<viewerId>   TTL 90 days (TRU-5)
// apply() is `transition()`: one TransactWriteItems with META guarded by state and version.
import { DynamoDBClient, TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import { DomainError, type ErrorCode, type Page, type Ulid } from '@frostlink/shared';
import { userKey } from '../users/dynamo-user-store.ts';
import type {
  AccessLogWriter,
  IncidentAggregate,
  IncidentChange,
  IncidentEventRecord,
  IncidentListOptions,
  IncidentRecord,
  IncidentStore,
  LivePositionRecord,
  LivePositionStore,
  NewIncident,
  OfferRecord,
  PlaceRecord,
  SecureLocationReader,
  SecureLocationRecord,
  UserLinkChange,
} from './incident-store.ts';

type TransactItem = NonNullable<TransactWriteCommandInput['TransactItems']>[number];

export interface IncidentTables {
  incidents: string;
  events: string;
  users: string;
  secureLocations?: string;
  accessLog?: string;
}

const META = 'META';
const KEY_FIELDS = new Set(['pk', 'sk', 'areaKey', 'personKey', 'personSort', 'expiresAt']);
const ACCESS_LOG_DAYS = 90;
const LIST_FETCH_LIMIT = 100;

export const incidentPk = (incidentId: Ulid): string => `INC#${incidentId}`;

export function toMetaItem(incident: IncidentRecord): Record<string, unknown> {
  return {
    pk: incidentPk(incident.incidentId),
    sk: META,
    ...incident,
    areaKey: incident.areaId,
    personKey: `REPORTER#${incident.reporterId}`,
    personSort: incident.createdAt,
  };
}

// The item was written from a record of type T by this store, so reading it back as T is sound;
// the type parameter only names which record the caller expects.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function strip<T>(item: Record<string, unknown>): T {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !KEY_FIELDS.has(key))) as T;
}

function userLinkItem(tableName: string, link: UserLinkChange): TransactItem {
  const Key = userKey(link.userId);
  switch (link.op) {
    case 'TAKE_PLACE':
      return {
        Update: {
          TableName: tableName,
          Key,
          UpdateExpression: 'SET activeIncidentId = :incident',
          ConditionExpression:
            'attribute_exists(pk) AND attribute_not_exists(activeIncidentId) AND suspended = :false AND approvalExpiresAt > :now',
          ExpressionAttributeValues: {
            ':incident': link.incidentId,
            ':false': false,
            ':now': link.now,
          },
        },
      };
    case 'FREE_PLACE':
      return {
        Update: {
          TableName: tableName,
          Key,
          UpdateExpression: 'REMOVE activeIncidentId',
          ConditionExpression:
            'attribute_not_exists(activeIncidentId) OR activeIncidentId = :incident',
          ExpressionAttributeValues: { ':incident': link.incidentId },
        },
      };
    case 'OPEN_REPORT':
      return {
        Update: {
          TableName: tableName,
          Key,
          UpdateExpression: 'ADD openReports :one',
          ConditionExpression:
            link.limit === null
              ? 'attribute_exists(pk)'
              : 'attribute_exists(pk) AND (attribute_not_exists(openReports) OR openReports < :limit)',
          ExpressionAttributeValues:
            link.limit === null ? { ':one': 1 } : { ':one': 1, ':limit': link.limit },
        },
      };
    case 'CLOSE_REPORT':
      return {
        Update: {
          TableName: tableName,
          Key,
          UpdateExpression: link.coins
            ? 'ADD openReports :minusOne, coins :coins'
            : 'ADD openReports :minusOne',
          ExpressionAttributeValues: link.coins
            ? { ':minusOne': -1, ':coins': link.coins }
            : { ':minusOne': -1 },
        },
      };
    case 'CONFIRM_JOB': {
      // One update per user per transaction: the job, its coins and its rating together.
      const parts = ['confirmedJobs :one'];
      const values: Record<string, number> = { ':one': 1 };
      if (link.coins) {
        parts.push('coins :coins');
        values[':coins'] = link.coins;
      }
      if (link.rating !== undefined) {
        parts.push('ratingSum :rating', 'ratingCount :one');
        values[':rating'] = link.rating;
      }
      return {
        Update: {
          TableName: tableName,
          Key,
          UpdateExpression: `ADD ${parts.join(', ')}`,
          ExpressionAttributeValues: values,
        },
      };
    }
  }
}

function userLinkFailure(link: UserLinkChange): ErrorCode {
  if (link.op === 'TAKE_PLACE') return 'ALREADY_ACTIVE';
  if (link.op === 'OPEN_REPORT') return 'TOO_MANY_OPEN_REPORTS';
  return 'CONFLICT';
}

const FAILURE_MESSAGES: Partial<Record<ErrorCode, string>> = {
  CONFLICT: 'The incident changed; read it again',
  ALREADY_ACTIVE: 'This volunteer cannot take a place now',
  TOO_MANY_OPEN_REPORTS: 'Too many open reports',
};

export class DynamoIncidentStore
  implements IncidentStore, SecureLocationReader, AccessLogWriter, LivePositionStore
{
  private readonly db: DynamoDBDocumentClient;

  constructor(
    private readonly tables: IncidentTables,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.db = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async get(incidentId: Ulid): Promise<IncidentAggregate | null> {
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tables.incidents,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': incidentPk(incidentId) },
        ConsistentRead: true,
      }),
    );
    const items = result.Items ?? [];
    const meta = items.find((item) => item.sk === META);
    if (!meta) return null;
    return {
      incident: strip<IncidentRecord>(meta),
      places: items
        .filter((item) => String(item.sk).startsWith('PLACE#'))
        .map((item) => strip<PlaceRecord>(item)),
      offers: items
        .filter((item) => String(item.sk).startsWith('OFFER#'))
        .map((item) => strip<OfferRecord>(item)),
    };
  }

  async create(input: NewIncident): Promise<void> {
    const items: TransactItem[] = [];
    const failures: ErrorCode[] = [];
    items.push({
      Put: {
        TableName: this.tables.incidents,
        Item: toMetaItem(input.incident),
        ConditionExpression: 'attribute_not_exists(pk)',
      },
    });
    failures.push('CONFLICT');
    if (!this.tables.secureLocations) {
      throw new Error('This function was not given the SecureLocations table');
    }
    items.push({
      Put: {
        TableName: this.tables.secureLocations,
        Item: { pk: incidentPk(input.location.incidentId), ...input.location },
      },
    });
    failures.push('CONFLICT');
    items.push(userLinkItem(this.tables.users, input.reporter));
    failures.push(userLinkFailure(input.reporter));
    items.push(this.eventItem(input.event));
    failures.push('CONFLICT');
    await this.write(items, failures);
  }

  async apply(change: IncidentChange): Promise<void> {
    const items: TransactItem[] = [];
    const failures: ErrorCode[] = [];
    const next: IncidentRecord = { ...change.next, version: change.expected.version + 1 };
    items.push({
      Put: {
        TableName: this.tables.incidents,
        Item: toMetaItem(next),
        ConditionExpression: '#state = :state AND #version = :version',
        ExpressionAttributeNames: { '#state': 'state', '#version': 'version' },
        ExpressionAttributeValues: {
          ':state': change.expected.state,
          ':version': change.expected.version,
        },
      },
    });
    failures.push('CONFLICT');
    // Places and offers need no conditions of their own: the META guard serialises every
    // change to this incident, and they are only ever written through apply().
    for (const place of change.places ?? []) {
      items.push({
        Put: {
          TableName: this.tables.incidents,
          Item: { pk: incidentPk(place.incidentId), sk: `PLACE#${place.userId}`, ...place },
        },
      });
      failures.push('CONFLICT');
    }
    for (const offer of change.offers ?? []) {
      items.push({
        Put: {
          TableName: this.tables.incidents,
          Item: {
            pk: incidentPk(offer.incidentId),
            sk: `OFFER#${offer.userId}`,
            ...offer,
            personKey: `OFFER#${offer.userId}`,
            personSort: offer.sentAt,
          },
        },
      });
      failures.push('CONFLICT');
    }
    for (const link of change.users ?? []) {
      items.push(userLinkItem(this.tables.users, link));
      failures.push(userLinkFailure(link));
    }
    items.push(this.eventItem(change.event));
    failures.push('CONFLICT');
    await this.write(items, failures);
  }

  async list(options: IncidentListOptions): Promise<Page<IncidentAggregate>> {
    const limit = Math.min(options.limit, LIST_FETCH_LIMIT);
    let aggregates: IncidentAggregate[];
    if (options.view === 'OFFERS') {
      const offers = await this.queryByPerson(`OFFER#${options.userId}`);
      const metas = await this.batchGetMeta(offers.map((offer) => String(offer.incidentId)));
      aggregates = offers.flatMap((offerItem) => {
        const offer = strip<OfferRecord>(offerItem);
        const incident = metas.get(offer.incidentId);
        return incident ? [{ incident, places: [], offers: [offer] }] : [];
      });
    } else if (options.view === 'MINE') {
      const metas = await this.queryByPerson(`REPORTER#${options.userId}`);
      aggregates = metas.map((item) => ({
        incident: strip<IncidentRecord>(item),
        places: [],
        offers: [],
      }));
    } else {
      const perArea = await Promise.all(options.areaIds.map((areaId) => this.queryByArea(areaId)));
      aggregates = perArea.flat().map((item) => ({
        incident: strip<IncidentRecord>(item),
        places: [],
        offers: [],
      }));
    }
    const filtered = aggregates
      .filter(({ incident }) => !options.state || incident.state === options.state)
      .filter(({ incident }) => !options.type || incident.type === options.type)
      .filter(({ incident }) => !options.category || incident.category === options.category)
      .sort((a, b) => (a.incident.updatedAt < b.incident.updatedAt ? 1 : -1));
    // Pilot scale: one page of the newest LIST_FETCH_LIMIT is enough (design §6.3).
    return { items: filtered.slice(0, limit), nextCursor: null };
  }

  async timeline(incidentId: Ulid): Promise<IncidentEventRecord[]> {
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tables.events,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': incidentPk(incidentId) },
        ScanIndexForward: true,
      }),
    );
    return (result.Items ?? []).map((item) => strip<IncidentEventRecord>(item));
  }

  /** One item per partner (pk INC#id, sk LIVE#user), overwritten every few seconds (21 Dec). */
  async putLivePosition(record: LivePositionRecord): Promise<void> {
    await this.db.send(
      new PutCommand({
        TableName: this.tables.incidents,
        Item: { pk: incidentPk(record.incidentId), sk: `LIVE#${record.userId}`, ...record },
      }),
    );
  }

  async getLivePosition(incidentId: Ulid, userId: string): Promise<LivePositionRecord | null> {
    const result = await this.db.send(
      new GetCommand({
        TableName: this.tables.incidents,
        Key: { pk: incidentPk(incidentId), sk: `LIVE#${userId}` },
        ConsistentRead: true,
      }),
    );
    return result.Item ? strip<LivePositionRecord>(result.Item) : null;
  }

  async getLocation(incidentId: Ulid): Promise<SecureLocationRecord | null> {
    if (!this.tables.secureLocations) {
      throw new Error('This function was not given the SecureLocations table');
    }
    const result = await this.db.send(
      new GetCommand({
        TableName: this.tables.secureLocations,
        Key: { pk: incidentPk(incidentId) },
        ConsistentRead: true,
      }),
    );
    return result.Item ? strip<SecureLocationRecord>(result.Item) : null;
  }

  async logAccess(entry: Parameters<AccessLogWriter['logAccess']>[0]): Promise<void> {
    if (!this.tables.accessLog) throw new Error('This function was not given the AccessLog table');
    const expiresAt = Math.floor(Date.parse(entry.at) / 1000) + ACCESS_LOG_DAYS * 24 * 3600;
    await this.db.send(
      new PutCommand({
        TableName: this.tables.accessLog,
        Item: {
          pk: incidentPk(entry.incidentId),
          sk: `${entry.at}#${entry.viewerId}`,
          ...entry,
          expiresAt,
        },
      }),
    );
  }

  private eventItem(event: IncidentEventRecord): TransactItem {
    return {
      Put: {
        TableName: this.tables.events,
        Item: { pk: incidentPk(event.incidentId), sk: event.eventId, ...event },
        ConditionExpression: 'attribute_not_exists(sk)',
      },
    };
  }

  private async write(items: TransactItem[], failures: ErrorCode[]): Promise<void> {
    try {
      await this.db.send(new TransactWriteCommand({ TransactItems: items }));
    } catch (error) {
      if (error instanceof TransactionCanceledException) {
        const reasons = error.CancellationReasons ?? [];
        const index = reasons.findIndex((reason) => reason.Code === 'ConditionalCheckFailed');
        const code = index >= 0 ? (failures[index] ?? 'CONFLICT') : 'CONFLICT';
        throw new DomainError(code, FAILURE_MESSAGES[code] ?? 'The change was refused');
      }
      throw error;
    }
  }

  private async queryByPerson(personKey: string): Promise<Record<string, unknown>[]> {
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tables.incidents,
        IndexName: 'byPerson',
        KeyConditionExpression: 'personKey = :key',
        ExpressionAttributeValues: { ':key': personKey },
        ScanIndexForward: false,
        Limit: LIST_FETCH_LIMIT,
      }),
    );
    return result.Items ?? [];
  }

  private async queryByArea(areaId: string): Promise<Record<string, unknown>[]> {
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.tables.incidents,
        IndexName: 'byArea',
        KeyConditionExpression: 'areaKey = :area',
        ExpressionAttributeValues: { ':area': areaId },
        ScanIndexForward: false,
        Limit: LIST_FETCH_LIMIT,
      }),
    );
    return result.Items ?? [];
  }

  private async batchGetMeta(incidentIds: string[]): Promise<Map<string, IncidentRecord>> {
    const found = new Map<string, IncidentRecord>();
    const unique = [...new Set(incidentIds)];
    for (let start = 0; start < unique.length; start += 100) {
      const keys = unique.slice(start, start + 100).map((id) => ({ pk: incidentPk(id), sk: META }));
      const result = await this.db.send(
        new BatchGetCommand({ RequestItems: { [this.tables.incidents]: { Keys: keys } } }),
      );
      for (const item of result.Responses?.[this.tables.incidents] ?? []) {
        const incident = strip<IncidentRecord>(item);
        found.set(incident.incidentId, incident);
      }
    }
    return found;
  }
}
