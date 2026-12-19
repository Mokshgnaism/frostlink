// DynamoDB MissionStore, on the single-table `Missions` table (plan §6).
//   Mission  pk=MISSION#<id>  sk=MISSION          areaKey=MISSION#<areaId>  (GSI byArea)
//   Member   pk=MISSION#<id>  sk=MEMBER#<userId>
//   Pledge   pk=MISSION#<id>  sk=PLEDGE#<pledgeId>
//   Request  pk=REQUEST#<id>  sk=REQUEST          areaKey=REQUEST#<areaId>  (GSI byArea)
//   Support  pk=REQUEST#<id>  sk=SUPPORT#<userId>
// Counters live on the mission/request item and change in the same transaction as the item
// they count, under conditions, so retries and races can't double-count.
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
  UpdateCommand,
  type TransactWriteCommandInput,
} from '@aws-sdk/lib-dynamodb';
import {
  DomainError,
  type AreaId,
  type IsoDateTime,
  type PersonRef,
  type Ulid,
  type UserId,
} from '@frostlink/shared';
import type {
  MemberRecord,
  MissionAskRecord,
  MissionRecord,
  MissionStore,
  PledgeRecord,
} from './mission-store.ts';

const LIST_LIMIT = 50;
const KEY_FIELDS = new Set(['pk', 'sk', 'areaKey']);

const missionKey = (missionId: Ulid) => ({ pk: `MISSION#${missionId}`, sk: 'MISSION' });
const memberKey = (missionId: Ulid, userId: UserId) => ({
  pk: `MISSION#${missionId}`,
  sk: `MEMBER#${userId}`,
});
const pledgeKey = (missionId: Ulid, pledgeId: Ulid) => ({
  pk: `MISSION#${missionId}`,
  sk: `PLEDGE#${pledgeId}`,
});
const askKey = (requestId: Ulid) => ({ pk: `REQUEST#${requestId}`, sk: 'REQUEST' });
const supportKey = (requestId: Ulid, userId: UserId) => ({
  pk: `REQUEST#${requestId}`,
  sk: `SUPPORT#${userId}`,
});

/** Drops the table's key attributes; the rest of the item is the record as written. */
function strip(item: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(item).filter(([key]) => !KEY_FIELDS.has(key)));
}

function isConditionFailure(error: unknown): boolean {
  return (
    error instanceof ConditionalCheckFailedException ||
    error instanceof TransactionCanceledException
  );
}

export class DynamoMissionStore implements MissionStore {
  private readonly documentClient: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.documentClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  /** Runs a conditional write; a failed condition means someone got there first. */
  private async conditional(write: () => Promise<unknown>, message: string): Promise<void> {
    try {
      await write();
    } catch (error) {
      if (isConditionFailure(error)) throw new DomainError('CONFLICT', message);
      throw error;
    }
  }

  private transact(items: TransactWriteCommandInput['TransactItems']) {
    return () => this.documentClient.send(new TransactWriteCommand({ TransactItems: items }));
  }

  private async queryPrefix<T>(pk: string, prefix: string): Promise<T[]> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': pk, ':prefix': prefix },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? []).map((item) => strip(item) as unknown as T);
  }

  private async queryArea<T>(areaKey: string): Promise<T[]> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: 'byArea',
        KeyConditionExpression: 'areaKey = :areaKey',
        ExpressionAttributeValues: { ':areaKey': areaKey },
        ScanIndexForward: false,
        Limit: LIST_LIMIT,
      }),
    );
    return (result.Items ?? []).map((item) => strip(item) as unknown as T);
  }

  async createMission(mission: MissionRecord): Promise<void> {
    const put = {
      TableName: this.tableName,
      Item: {
        ...missionKey(mission.missionId),
        areaKey: `MISSION#${mission.areaId}`,
        ...mission,
      },
      ConditionExpression: 'attribute_not_exists(pk)',
    };
    if (!mission.requestId) {
      await this.conditional(() => this.documentClient.send(new PutCommand(put)), 'Mission exists');
      return;
    }
    await this.conditional(
      this.transact([
        { Put: put },
        {
          Update: {
            TableName: this.tableName,
            Key: askKey(mission.requestId),
            UpdateExpression: 'SET #state = :hosted, missionId = :missionId',
            ConditionExpression: '#state = :open',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: {
              ':hosted': 'HOSTED',
              ':open': 'OPEN',
              ':missionId': mission.missionId,
            },
          },
        },
      ]),
      'The request is no longer open',
    );
  }

  async getMission(missionId: Ulid): Promise<MissionRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: missionKey(missionId),
        ConsistentRead: true,
      }),
    );
    return result.Item ? (strip(result.Item) as unknown as MissionRecord) : null;
  }

  listMissions(areaId: AreaId): Promise<MissionRecord[]> {
    return this.queryArea<MissionRecord>(`MISSION#${areaId}`);
  }

  listMembers(missionId: Ulid): Promise<MemberRecord[]> {
    return this.queryPrefix<MemberRecord>(`MISSION#${missionId}`, 'MEMBER#');
  }

  listPledges(missionId: Ulid): Promise<PledgeRecord[]> {
    return this.queryPrefix<PledgeRecord>(`MISSION#${missionId}`, 'PLEDGE#');
  }

  async join(member: MemberRecord, roleIndex: number): Promise<void> {
    await this.conditional(
      this.transact([
        {
          Update: {
            TableName: this.tableName,
            Key: missionKey(member.missionId),
            UpdateExpression: `SET #roles[${String(roleIndex)}].#taken = #roles[${String(roleIndex)}].#taken + :one`,
            ConditionExpression: `#state = :open AND #roles[${String(roleIndex)}].#taken < #roles[${String(roleIndex)}].#places`,
            ExpressionAttributeNames: {
              '#roles': 'roles',
              '#taken': 'taken',
              '#places': 'places',
              '#state': 'state',
            },
            ExpressionAttributeValues: { ':one': 1, ':open': 'OPEN' },
          },
        },
        {
          Put: {
            TableName: this.tableName,
            Item: { ...memberKey(member.missionId, member.person.userId), ...member },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ]),
      'The place was taken, or you already hold a role',
    );
  }

  async leave(missionId: Ulid, userId: UserId, roleIndex: number): Promise<void> {
    await this.conditional(
      this.transact([
        {
          Update: {
            TableName: this.tableName,
            Key: missionKey(missionId),
            UpdateExpression: `SET #roles[${String(roleIndex)}].#taken = #roles[${String(roleIndex)}].#taken - :one`,
            ConditionExpression: `#roles[${String(roleIndex)}].#taken > :zero`,
            ExpressionAttributeNames: { '#roles': 'roles', '#taken': 'taken' },
            ExpressionAttributeValues: { ':one': 1, ':zero': 0 },
          },
        },
        {
          Delete: {
            TableName: this.tableName,
            Key: memberKey(missionId, userId),
            ConditionExpression: 'attribute_exists(pk)',
          },
        },
      ]),
      'You do not hold a role',
    );
  }

  async addPledge(pledge: PledgeRecord): Promise<void> {
    await this.conditional(
      this.transact([
        {
          Update: {
            TableName: this.tableName,
            Key: missionKey(pledge.missionId),
            UpdateExpression: 'ADD pledged :quantity',
            ConditionExpression: '#state = :open',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: { ':quantity': pledge.quantity, ':open': 'OPEN' },
          },
        },
        {
          Put: {
            TableName: this.tableName,
            Item: { ...pledgeKey(pledge.missionId, pledge.pledgeId), ...pledge },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
      ]),
      'The mission is not open',
    );
  }

  async confirmPledge(
    missionId: Ulid,
    pledgeId: Ulid,
    quantity: number,
    by: PersonRef,
  ): Promise<void> {
    await this.conditional(
      this.transact([
        {
          Update: {
            TableName: this.tableName,
            Key: missionKey(missionId),
            UpdateExpression: 'ADD confirmed :quantity',
            ConditionExpression: '#state = :open',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: { ':quantity': quantity, ':open': 'OPEN' },
          },
        },
        {
          Update: {
            TableName: this.tableName,
            Key: pledgeKey(missionId, pledgeId),
            UpdateExpression:
              'SET #state = :confirmed, confirmedQuantity = :quantity, confirmedBy = :by',
            ConditionExpression: '#state = :pledged',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: {
              ':confirmed': 'CONFIRMED',
              ':pledged': 'PLEDGED',
              ':quantity': quantity,
              ':by': by,
            },
          },
        },
      ]),
      'The pledge was already confirmed',
    );
  }

  async finish(missionId: Ulid, at: IsoDateTime): Promise<void> {
    await this.conditional(
      () =>
        this.documentClient.send(
          new UpdateCommand({
            TableName: this.tableName,
            Key: missionKey(missionId),
            UpdateExpression: 'SET #state = :finished, finishedAt = :at',
            ConditionExpression: '#state = :open',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: { ':finished': 'FINISHED', ':open': 'OPEN', ':at': at },
          }),
        ),
      'The mission is already finished',
    );
  }

  async createAsk(ask: MissionAskRecord): Promise<void> {
    await this.conditional(
      () =>
        this.documentClient.send(
          new PutCommand({
            TableName: this.tableName,
            Item: { ...askKey(ask.requestId), areaKey: `REQUEST#${ask.areaId}`, ...ask },
            ConditionExpression: 'attribute_not_exists(pk)',
          }),
        ),
      'Request exists',
    );
  }

  async getAsk(requestId: Ulid): Promise<MissionAskRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({ TableName: this.tableName, Key: askKey(requestId), ConsistentRead: true }),
    );
    return result.Item ? (strip(result.Item) as unknown as MissionAskRecord) : null;
  }

  listAsks(areaId: AreaId): Promise<MissionAskRecord[]> {
    return this.queryArea<MissionAskRecord>(`REQUEST#${areaId}`);
  }

  async supportedBy(userId: UserId, requestIds: Ulid[]): Promise<Set<Ulid>> {
    if (requestIds.length === 0) return new Set();
    const result = await this.documentClient.send(
      new BatchGetCommand({
        RequestItems: {
          [this.tableName]: {
            Keys: requestIds.slice(0, 100).map((id) => supportKey(id, userId)),
            ProjectionExpression: 'pk',
          },
        },
      }),
    );
    const found = result.Responses?.[this.tableName] ?? [];
    return new Set(found.map((item) => String(item.pk).slice('REQUEST#'.length)));
  }

  async support(requestId: Ulid, userId: UserId): Promise<boolean> {
    try {
      await this.transact([
        {
          Put: {
            TableName: this.tableName,
            Item: { ...supportKey(requestId, userId), requestId, userId },
            ConditionExpression: 'attribute_not_exists(pk)',
          },
        },
        {
          Update: {
            TableName: this.tableName,
            Key: askKey(requestId),
            UpdateExpression: 'ADD supporters :one',
            ConditionExpression: 'attribute_exists(pk)',
            ExpressionAttributeValues: { ':one': 1 },
          },
        },
      ])();
      return true;
    } catch (error) {
      if (isConditionFailure(error)) return false;
      throw error;
    }
  }

  async decline(requestId: Ulid, reason: string, by: PersonRef): Promise<void> {
    await this.conditional(
      () =>
        this.documentClient.send(
          new UpdateCommand({
            TableName: this.tableName,
            Key: askKey(requestId),
            UpdateExpression: 'SET #state = :declined, declineReason = :reason, decidedBy = :by',
            ConditionExpression: '#state = :open',
            ExpressionAttributeNames: { '#state': 'state' },
            ExpressionAttributeValues: {
              ':declined': 'DECLINED',
              ':open': 'OPEN',
              ':reason': reason,
              ':by': by,
            },
          }),
        ),
      'The request is no longer open',
    );
  }
}
