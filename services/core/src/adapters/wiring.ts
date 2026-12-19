// Builds the real adapters once per Lambda container. Handlers import from here. Owner: P1.
import { Logger } from '@aws-lambda-powertools/logger';
import {
  DynamoAreaStore,
  DynamoIdempotencyStore,
  DynamoMissionStore,
  DynamoUserStore,
  S3PhotoStore,
  type ApiDeps,
} from '@frostlink/backend';
import type { MissionPorts } from '../domain/missions.ts';
import type { UserPorts } from '../domain/user-use-cases.ts';

const usersTable = process.env.USERS_TABLE ?? '';

export const logger = new Logger();
export const userStore = new DynamoUserStore(usersTable);
export const areaStore = new DynamoAreaStore(usersTable);
export const idempotency = new DynamoIdempotencyStore(process.env.IDEMPOTENCY_TABLE ?? '');
export const apiDeps: ApiDeps = { userStore, logger, idempotency };
export const photoStore = new S3PhotoStore(process.env.PHOTOS_BUCKET ?? '');
export const userPorts: UserPorts = { users: userStore, areas: areaStore, photos: photoStore };
export const missionPorts: MissionPorts = {
  missions: new DynamoMissionStore(process.env.MISSIONS_TABLE ?? ''),
  areas: areaStore,
};
