// GET /me (docs/api/p1-platform-auth.md §3.1). Owner: P1.
import { Logger } from '@aws-lambda-powertools/logger';
import { DynamoUserStore, ok, withApi } from '@frostlink/backend';
import { toMe } from '../domain/me.ts';

const logger = new Logger();
const userStore = new DynamoUserStore(process.env.USERS_TABLE ?? '');

export const handler = withApi({ userStore, logger }, { auth: 'ANY' }, ({ user, now }) =>
  Promise.resolve(ok(toMe(user, now))),
);
