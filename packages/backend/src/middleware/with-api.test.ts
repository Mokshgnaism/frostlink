import { Logger } from '@aws-lambda-powertools/logger';
import { DomainError, UpdateMeRequestSchema } from '@frostlink/shared';
import { describe, expect, it } from 'vitest';
import { ok } from '../http/responses.ts';
import { InMemoryUserStore } from '../users/in-memory-user-store.ts';
import { newUserRecord } from '../users/user-record.ts';
import { withApi, type ApiEvent } from './with-api.ts';

const USER_ID = '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13';
const NOW = new Date('2026-12-19T10:00:00Z');
const logger = new Logger({ logLevel: 'SILENT' });

function makeEvent(overrides: { body?: string; claims?: Record<string, string> } = {}): ApiEvent {
  return {
    version: '2.0',
    routeKey: 'PUT /me',
    rawPath: '/me',
    rawQueryString: '',
    headers: {},
    isBase64Encoded: false,
    body: overrides.body,
    requestContext: {
      accountId: '1',
      apiId: 'api',
      domainName: 'x',
      domainPrefix: 'x',
      http: {
        method: 'PUT',
        path: '/me',
        protocol: 'HTTP/1.1',
        sourceIp: '1.1.1.1',
        userAgent: 't',
      },
      requestId: 'req-1',
      routeKey: 'PUT /me',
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
});
