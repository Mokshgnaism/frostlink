import { Logger } from '@aws-lambda-powertools/logger';
import { DomainError, UpdateMeRequestSchema } from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { ok } from '../http/responses.ts';
import { InMemoryIdempotencyStore } from '../idempotency/in-memory-idempotency-store.ts';
import { InMemoryUserStore } from '../users/in-memory-user-store.ts';
import { newUserRecord } from '../users/user-record.ts';
import { withApi, type ApiEvent } from './with-api.ts';

const USER_ID = '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13';
const NOW = new Date('2026-12-19T10:00:00Z');
const logger = new Logger({ logLevel: 'SILENT' });

function makeEvent(
  overrides: {
    body?: string;
    claims?: Record<string, string>;
    method?: string;
    headers?: Record<string, string>;
  } = {},
): ApiEvent {
  const method = overrides.method ?? 'GET';
  return {
    version: '2.0',
    routeKey: `${method} /me`,
    rawPath: '/me',
    rawQueryString: '',
    headers: overrides.headers ?? {},
    isBase64Encoded: false,
    body: overrides.body,
    requestContext: {
      accountId: '1',
      apiId: 'api',
      domainName: 'x',
      domainPrefix: 'x',
      http: {
        method,
        path: '/me',
        protocol: 'HTTP/1.1',
        sourceIp: '1.1.1.1',
        userAgent: 't',
      },
      requestId: 'req-1',
      routeKey: `${method} /me`,
      stage: '$default',
      time: '',
      timeEpoch: 0,
      authorizer: {
        principalId: '',
        integrationLatency: 0,
        jwt: {
          claims: overrides.claims ?? { sub: USER_ID, email: 'test.volunteer@example.com' },
          scopes: [],
        },
      },
    },
  } as ApiEvent;
}

function parse(result: { body?: string | undefined }): Record<string, unknown> {
  return JSON.parse(result.body ?? '{}') as Record<string, unknown>;
}

describe('withApi', () => {
  it('creates the profile on the first request and passes it to the handler', async () => {
    const userStore = new InMemoryUserStore();
    const handler = withApi({ userStore, logger, now: () => NOW }, { auth: 'ANY' }, ({ user }) =>
      Promise.resolve(ok({ role: user.role })),
    );
    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(200);
    expect(parse(result)).toEqual({ role: 'MEMBER' });
    expect(userStore.users.get(USER_ID)?.email).toBe('test.volunteer@example.com');
  });

  it('TRU-4: reads suspension from the store, not the token, so it applies on the next request', async () => {
    const userStore = new InMemoryUserStore();
    userStore.users.set(USER_ID, {
      ...newUserRecord(USER_ID, 'test.volunteer@example.com', NOW),
      volunteerStatus: 'APPROVED',
      approvalExpiresAt: '2027-03-01T00:00:00Z',
      suspended: true,
    });
    const handler = withApi(
      { userStore, logger, now: () => NOW },
      { auth: 'APPROVED_VOLUNTEER' },
      () => Promise.resolve(ok({})),
    );
    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(403);
    expect(parse(result).code).toBe('ACCOUNT_SUSPENDED');
  });

  it('TRU-1: an applicant cannot use volunteer routes', async () => {
    const userStore = new InMemoryUserStore();
    userStore.users.set(USER_ID, {
      ...newUserRecord(USER_ID, 'test.volunteer@example.com', NOW),
      volunteerStatus: 'APPLICANT',
    });
    const handler = withApi(
      { userStore, logger, now: () => NOW },
      { auth: 'APPROVED_VOLUNTEER' },
      () => Promise.resolve(ok({})),
    );
    expect(parse(await handler(makeEvent())).code).toBe('NOT_A_VOLUNTEER');
  });

  it('MAN-4: a removed manager is refused on the next request', async () => {
    const userStore = new InMemoryUserStore();
    userStore.users.set(USER_ID, newUserRecord(USER_ID, 'test.manager@example.com', NOW));
    const handler = withApi({ userStore, logger, now: () => NOW }, { auth: 'MANAGER' }, () =>
      Promise.resolve(ok({})),
    );
    expect((await handler(makeEvent())).statusCode).toBe(403);
  });

  it('REP-2: a bad body returns 400 naming the field', async () => {
    const handler = withApi(
      { userStore: new InMemoryUserStore(), logger, now: () => NOW },
      { auth: 'ANY', body: UpdateMeRequestSchema },
      () => Promise.resolve(ok({})),
    );
    const result = await handler(makeEvent({ body: '{"preferences":{"travelKm":50}}' }));
    expect(result.statusCode).toBe(400);
    expect(parse(result)).toMatchObject({
      code: 'VALIDATION_FAILED',
      field: 'body.preferences.travelKm',
      requestId: 'req-1',
    });
  });

  it('returns 400 for a body that is not JSON', async () => {
    const handler = withApi(
      { userStore: new InMemoryUserStore(), logger, now: () => NOW },
      { auth: 'ANY', body: UpdateMeRequestSchema },
      () => Promise.resolve(ok({})),
    );
    expect((await handler(makeEvent({ body: '{oops' }))).statusCode).toBe(400);
  });

  it('maps a DomainError from the handler to its status', async () => {
    const handler = withApi(
      { userStore: new InMemoryUserStore(), logger, now: () => NOW },
      { auth: 'ANY' },
      () =>
        Promise.reject(new DomainError('INVALID_STATE', 'Not now', { details: { current: 'X' } })),
    );
    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(409);
    expect(parse(result)).toMatchObject({ code: 'INVALID_STATE', details: { current: 'X' } });
  });

  it('hides unexpected errors behind a 500 INTERNAL', async () => {
    const handler = withApi(
      { userStore: new InMemoryUserStore(), logger, now: () => NOW },
      { auth: 'ANY' },
      () => Promise.reject(new Error('database exploded')),
    );
    const result = await handler(makeEvent());
    expect(result.statusCode).toBe(500);
    expect(parse(result).message).not.toContain('database');
  });

  it('refuses an access token without the email claim', async () => {
    const handler = withApi(
      { userStore: new InMemoryUserStore(), logger, now: () => NOW },
      { auth: 'ANY' },
      () => Promise.resolve(ok({})),
    );
    expect((await handler(makeEvent({ claims: { sub: USER_ID } }))).statusCode).toBe(403);
  });

  describe('Idempotency-Key (QUA-2)', () => {
    const KEY = '3b0c6f0e-8d0a-4d8f-9a55-0c1d2e3f4a5b';
    const BODY = '{"displayName":"Asha"}';

    function counted(idempotency = new InMemoryIdempotencyStore(), status = 200) {
      let runs = 0;
      const handler = withApi(
        { userStore: new InMemoryUserStore(), logger, now: () => NOW, idempotency },
        { auth: 'ANY', body: UpdateMeRequestSchema },
        () => {
          runs += 1;
          return Promise.resolve({ ...ok({ run: runs }), statusCode: status });
        },
      );
      return { handler, idempotency, runs: () => runs };
    }

    const put = (headers: Record<string, string> = { 'idempotency-key': KEY }, body = BODY) =>
      makeEvent({ method: 'PUT', headers, body });

    it('QUA-2: a retry with the same key and body returns the first response without running again', async () => {
      const { handler, runs } = counted();
      const first = await handler(put());
      const second = await handler(put());
      expect(runs()).toBe(1);
      expect(second.statusCode).toBe(200);
      expect(second.body).toBe(first.body);
      expect(second.headers?.['idempotent-replayed']).toBe('true');
    });

    it('QUA-2: the same key with a different body is refused with 422', async () => {
      const { handler, runs } = counted();
      await handler(put());
      const result = await handler(put(undefined, '{"displayName":"Ravi"}'));
      expect(result.statusCode).toBe(422);
      expect(parse(result).code).toBe('IDEMPOTENCY_KEY_REUSED');
      expect(runs()).toBe(1);
    });

    it('requires a UUID v4 key on PUT', async () => {
      const { handler, runs } = counted();
      for (const headers of [{}, { 'idempotency-key': 'not-a-uuid' }]) {
        const result = await handler(put(headers));
        expect(result.statusCode).toBe(400);
        expect(parse(result).field).toBe('headers.idempotency-key');
      }
      expect(runs()).toBe(0);
    });

    it('keys are per user: another user with the same key runs normally', async () => {
      const { handler, runs } = counted();
      await handler(put());
      const other = makeEvent({
        method: 'PUT',
        headers: { 'idempotency-key': KEY },
        body: BODY,
        claims: { sub: '7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d', email: 'test.other@example.com' },
      });
      expect((await handler(other)).statusCode).toBe(200);
      expect(runs()).toBe(2);
    });

    it('does not save an error, so the client may retry with the same key', async () => {
      const failing = counted(undefined, 409);
      expect((await failing.handler(put())).statusCode).toBe(409);
      expect(failing.idempotency.records.size).toBe(0);
      const retry = counted(failing.idempotency);
      expect((await retry.handler(put())).statusCode).toBe(200);
    });

    it('answers 409 while the first request with the key is still running', async () => {
      let finish: () => void = () => undefined;
      const handler = withApi(
        {
          userStore: new InMemoryUserStore(),
          logger,
          now: () => NOW,
          idempotency: new InMemoryIdempotencyStore(),
        },
        { auth: 'ANY', body: UpdateMeRequestSchema },
        () =>
          new Promise((resolve) => {
            finish = () => {
              resolve(ok({}));
            };
          }),
      );
      const first = handler(put());
      await new Promise((resolve) => setTimeout(resolve, 0));
      const second = await handler(put());
      expect(second.statusCode).toBe(409);
      expect(parse(second).code).toBe('CONFLICT');
      finish();
      expect((await first).statusCode).toBe(200);
    });

    it('GET routes and idempotent: false routes need no key', async () => {
      const idempotency = new InMemoryIdempotencyStore();
      const get = withApi(
        { userStore: new InMemoryUserStore(), logger, idempotency },
        { auth: 'ANY' },
        () => Promise.resolve(ok({})),
      );
      expect((await get(makeEvent())).statusCode).toBe(200);
      const ticket = withApi(
        { userStore: new InMemoryUserStore(), logger, idempotency },
        { auth: 'ANY', idempotent: false },
        () => Promise.resolve(ok({})),
      );
      expect((await ticket(makeEvent({ method: 'POST' }))).statusCode).toBe(200);
      expect(idempotency.records.size).toBe(0);
    });
  });
});
