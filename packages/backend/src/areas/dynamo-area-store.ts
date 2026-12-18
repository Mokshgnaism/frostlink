// DynamoDB implementation of AreaStore. All areas share one partition so listing is one Query.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import type { AreaId } from '@frostlink/shared';
import type { AreaRecord, AreaStore } from './area-record.ts';

const AREAS_PK = 'AREAS';
const AREA_PREFIX = 'AREA#';

export function areaKey(areaId: AreaId): { pk: string; sk: string } {
  return { pk: AREAS_PK, sk: `${AREA_PREFIX}${areaId}` };
}

function fromAreaItem(item: Record<string, unknown>): AreaRecord {
  return {
    areaId: String(item.areaId),
    name: String(item.name),
    centre: item.centre as AreaRecord['centre'],
    radiusM: Number(item.radiusM),
    managers: (item.managers ?? {}) as AreaRecord['managers'],
  };
}

export class DynamoAreaStore implements AreaStore {
  private readonly documentClient: DynamoDBDocumentClient;

  constructor(
    private readonly tableName: string,
    client: DynamoDBClient = new DynamoDBClient({}),
  ) {
    this.documentClient = DynamoDBDocumentClient.from(client);
  }

  async get(areaId: AreaId): Promise<AreaRecord | null> {
    const result = await this.documentClient.send(
      new GetCommand({ TableName: this.tableName, Key: areaKey(areaId), ConsistentRead: true }),
    );
    return result.Item ? fromAreaItem(result.Item) : null;
  }

  async list(): Promise<AreaRecord[]> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :prefix)',
        ExpressionAttributeValues: { ':pk': AREAS_PK, ':prefix': AREA_PREFIX },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? []).map(fromAreaItem);
  }

  async put(area: AreaRecord): Promise<void> {
    await this.documentClient.send(
      new PutCommand({ TableName: this.tableName, Item: { ...areaKey(area.areaId), ...area } }),
    );
  }
}
