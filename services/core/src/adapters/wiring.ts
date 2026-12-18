// Builds the real adapters once per Lambda container. Handlers import from here. Owner: P1.
import { Logger } from '@aws-lambda-powertools/logger';
import { DynamoAreaStore, DynamoUserStore, type ApiDeps } from '@frostlink/backend';
import type { UserPorts } from '../domain/user-use-cases.ts';

const usersTable = process.env.USERS_TABLE ?? '';

export const logger = new Logger();
export const userStore = new DynamoUserStore(usersTable);
export const areaStore = new DynamoAreaStore(usersTable);
export const apiDeps: ApiDeps = { userStore, logger };
export const userPorts: UserPorts = { users: userStore, areas: areaStore };
