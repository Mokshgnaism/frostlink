import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { describe, expect, it } from 'vitest';
import { makeHandler, standInUsername } from './account-lookup.ts';

const directory = {
  usernameFor: (_pool: string, phone: string) =>
    Promise.resolve(phone === '+919876543210' ? 'real-user-id' : null),
};
const lookup = makeHandler(directory, 'pool', 'secret');
const call = (body: string) =>
  lookup({ body } as APIGatewayProxyEventV2).then((result) => ({
    status: result.statusCode,
    body: JSON.parse(result.body ?? '{}') as { username?: string; code?: string },
  }));

describe('log in with a phone number (POST /auth/lookup, 21 Dec)', () => {
  it('gives the account for a known number', async () => {
    expect(await call('{"phone":"+919876543210"}')).toEqual({
      status: 200,
      body: { username: 'real-user-id' },
    });
  });

  it('gives an unknown number a stable, UUID-shaped stand-in, not "not found"', async () => {
    const first = await call('{"phone":"+911234567890"}');
    const again = await call('{"phone":"+911234567890"}');
    expect(first.status).toBe(200);
    expect(first.body.username).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(again.body.username).toBe(first.body.username);
    expect(standInUsername('+911234567890', 'other-secret')).not.toBe(first.body.username);
  });

  it('refuses anything that is not a +digits number', async () => {
    expect((await call('{"phone":"9876543210"}')).status).toBe(400);
    expect((await call('{"phone":"+91 98765\\"x"}')).status).toBe(400);
    expect((await call('not json')).status).toBe(400);
  });
});
