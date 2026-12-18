// Builds the real adapters once per Lambda container. Handlers import from here. Owner: P3.
// Each function's IAM role only allows the tables it uses, so wiring an unused store is harmless.
import { Logger } from '@aws-lambda-powertools/logger';
import { DynamoUserStore, type ApiDeps } from '@frostlink/backend';
import { ApiGatewayPusher } from './api-gateway-pusher.ts';
import { DynamoConnectionStore } from './dynamo-connection-store.ts';
import { DynamoInboxStore } from './dynamo-inbox-store.ts';

export const logger = new Logger();

const connectionStore = new DynamoConnectionStore(process.env.CONNECTIONS_TABLE ?? '');
export const tickets = connectionStore;
export const connections = connectionStore;
export const inbox = new DynamoInboxStore(process.env.INBOX_TABLE ?? '');

/** Only functions that push have WS_ENDPOINT set. */
export const pusher = new ApiGatewayPusher(process.env.WS_ENDPOINT ?? 'https://localhost');

/** For the HTTP routes: withApi reads the caller from the core's Users table (TRU-4). */
export const apiDeps: ApiDeps = {
  userStore: new DynamoUserStore(process.env.USERS_TABLE ?? ''),
  logger,
};
