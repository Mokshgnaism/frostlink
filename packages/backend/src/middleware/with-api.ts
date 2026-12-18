// Every HTTP Lambda is wrapped in withApi (CODING_GUIDELINES §6.1, docs/api/p1-platform-auth.md §5).
// It: reads the signed-in user from DynamoDB (never trusting roles in the token),
// checks the auth level, validates body/query/params with shared Zod schemas,
// and turns every error into the shared error shape.
import type { Logger } from '@aws-lambda-powertools/logger';
import { DomainError, isDomainError } from '@frostlink/shared';
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import type { ZodType, z } from 'zod';
import { problem, type HttpResponse } from '../http/responses.ts';
import { assertAccess, type AuthLevel } from '../users/access.ts';
import { newUserRecord, type UserRecord, type UserStore } from '../users/user-record.ts';

export interface ApiDeps {
  userStore: UserStore;
  logger: Logger;
  now?: () => Date;
}

type Parsed<S> = S extends ZodType ? z.output<S> : undefined;

export interface ApiContext<B, Q, P> {
  user: UserRecord;
  body: Parsed<B>;
  query: Parsed<Q>;
  params: Parsed<P>;
  requestId: string;
  now: Date;
  logger: Logger;
}

export type ApiEvent = APIGatewayProxyEventV2WithJWTAuthorizer;
export type ApiHandler = (event: ApiEvent) => Promise<APIGatewayProxyStructuredResultV2>;

function parsePart<S extends ZodType | undefined>(
  schema: S,
  value: unknown,
  part: 'body' | 'query' | 'params',
): Parsed<S> {
  if (!schema) return undefined as Parsed<S>;
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.map(String).join('.') ?? '';
    throw new DomainError('VALIDATION_FAILED', issue?.message ?? 'Invalid request', {
      field: path ? `${part}.${path}` : part,
    });
  }
  return result.data as Parsed<S>;
}

function readJsonBody(event: ApiEvent): unknown {
  if (!event.body) return {};
  const text = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DomainError('VALIDATION_FAILED', 'Body is not valid JSON', { field: 'body' });
  }
}

function claim(event: ApiEvent, name: string): string | undefined {
  const value = event.requestContext.authorizer.jwt.claims[name];
  return typeof value === 'string' ? value : undefined;
}

export function withApi<
  B extends ZodType | undefined = undefined,
  Q extends ZodType | undefined = undefined,
  P extends ZodType | undefined = undefined,
>(
  deps: ApiDeps,
  options: { auth: AuthLevel; body?: B; query?: Q; params?: P },
  handler: (context: ApiContext<B, Q, P>) => Promise<HttpResponse>,
): ApiHandler {
  return async (event) => {
    const requestId = event.requestContext.requestId;
    const now = (deps.now ?? (() => new Date()))();
    const logger = deps.logger;
    logger.appendKeys({ requestId, route: event.routeKey });

    try {
      // The JWT authorizer has already checked signature, expiry and audience.
      const userId = claim(event, 'sub');
      const email = claim(event, 'email');
      if (!userId || !email) {
        throw new DomainError('FORBIDDEN', 'Use the ID token, which carries sub and email');
      }

      const user =
        (await deps.userStore.get(userId)) ??
        (await deps.userStore.createIfMissing(newUserRecord(userId, email, now)));
      assertAccess(user, options.auth, now);

      const context: ApiContext<B, Q, P> = {
        user,
        body: parsePart(options.body as B, options.body ? readJsonBody(event) : undefined, 'body'),
        query: parsePart(options.query as Q, event.queryStringParameters ?? {}, 'query'),
        params: parsePart(options.params as P, event.pathParameters ?? {}, 'params'),
        requestId,
        now,
        logger,
      };
      return await handler(context);
    } catch (error) {
      if (isDomainError(error)) {
        logger.info('request refused', { code: error.code, status: error.status });
        return problem(error.status, {
          code: error.code,
          message: error.message,
          ...(error.field ? { field: error.field } : {}),
          ...(error.details ? { details: error.details } : {}),
          requestId,
        });
      }
      logger.error('unhandled error', error as Error);
      return problem(500, { code: 'INTERNAL', message: 'Something went wrong', requestId });
    } finally {
      logger.removeKeys(['requestId', 'route']);
    }
  };
}
