// Every HTTP Lambda is wrapped in withApi (CODING_GUIDELINES §6.1, docs/api/p1-platform-auth.md §5).
// It: reads the signed-in user from DynamoDB (never trusting roles in the token),
// checks the auth level, validates body/query/params with shared Zod schemas,
// replays POST/PUT retries that carry the same Idempotency-Key,
// and turns every error into the shared error shape.
import { createHash } from 'node:crypto';
import type { Logger } from '@aws-lambda-powertools/logger';
import { DomainError, isDomainError } from '@frostlink/shared';
import type {
  APIGatewayProxyEventV2WithJWTAuthorizer,
  APIGatewayProxyStructuredResultV2,
} from 'aws-lambda';
import { z, type ZodType } from 'zod';
import { problem, type HttpResponse } from '../http/responses.ts';
import { runOnce, type IdempotencyStore } from '../idempotency/idempotency-store.ts';
import { assertAccess, type AuthLevel } from '../users/access.ts';
import { newUserRecord, type UserRecord, type UserStore } from '../users/user-record.ts';

export interface ApiDeps {
  userStore: UserStore;
  logger: Logger;
  /** Needed by every function with an idempotent (POST/PUT) route. */
  idempotency?: IdempotencyStore;
  now?: () => Date;
}

export interface ApiOptions<B, Q, P> {
  auth: AuthLevel;
  body?: B;
  query?: Q;
  params?: P;
  /**
   * Replay retries that send the same Idempotency-Key (docs/api/README.md §3).
   * Default: true for POST and PUT. Set false for routes whose every call must run,
   * such as handing out a one-time ticket.
   */
  idempotent?: boolean;
}

const IDEMPOTENT_METHODS = new Set(['POST', 'PUT']);
const IdempotencyKeySchema = z.uuid({ version: 'v4' });

type Parsed<S> = S extends ZodType ? z.output<S> : undefined;

export interface ApiContext<B, Q, P> {
  user: UserRecord;
  body: Parsed<B>;
  query: Parsed<Q>;
  params: Parsed<P>;
  requestId: string;
  now: Date;
  /** When this sign-in happened (the token's auth_time), or null if the token lacks it. */
  signedInAt: Date | null;
  /** The caller's phone number from the ID token (sets their currency, 21 Dec), or null. */
  phone: string | null;
  /** The email in the ID token: the login email, after any verified change (21 Dec). */
  tokenEmail: string;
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

function rawBody(event: ApiEvent): string {
  if (!event.body) return '';
  return event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
}

function readJsonBody(event: ApiEvent): unknown {
  const text = rawBody(event);
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DomainError('VALIDATION_FAILED', 'Body is not valid JSON', { field: 'body' });
  }
}

function readIdempotencyKey(event: ApiEvent): string {
  const result = IdempotencyKeySchema.safeParse(event.headers['idempotency-key']);
  if (!result.success) {
    throw new DomainError('VALIDATION_FAILED', 'Send an Idempotency-Key header with a UUID v4', {
      field: 'headers.idempotency-key',
    });
  }
  return result.data;
}

/** The same key may only ever stand for one method, path and body. */
function requestHash(event: ApiEvent): string {
  return createHash('sha256')
    .update(`${event.requestContext.http.method} ${event.rawPath}\n${rawBody(event)}`)
    .digest('hex');
}

function claim(event: ApiEvent, name: string): string | undefined {
  const value = event.requestContext.authorizer.jwt.claims[name];
  return typeof value === 'string' ? value : undefined;
}

/** auth_time is seconds since 1970; API Gateway passes JWT claims as strings. */
function authTime(event: ApiEvent): Date | null {
  const value = event.requestContext.authorizer.jwt.claims.auth_time;
  const seconds = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
}

export function withApi<
  B extends ZodType | undefined = undefined,
  Q extends ZodType | undefined = undefined,
  P extends ZodType | undefined = undefined,
>(
  deps: ApiDeps,
  options: ApiOptions<B, Q, P>,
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
        signedInAt: authTime(event),
        phone: claim(event, 'phone_number') ?? null,
        tokenEmail: email,
        logger,
      };

      const idempotent =
        options.idempotent ?? IDEMPOTENT_METHODS.has(event.requestContext.http.method);
      if (!idempotent) return await handler(context);

      const key = readIdempotencyKey(event);
      if (!deps.idempotency) {
        throw new Error('withApi: this route is idempotent but ApiDeps.idempotency is not wired');
      }
      return await runOnce(
        deps.idempotency,
        { id: `${userId}#${key}`, requestHash: requestHash(event), now },
        () => handler(context),
      );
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
