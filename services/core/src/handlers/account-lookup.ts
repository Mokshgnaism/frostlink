// POST /auth/lookup (public, added 21 Dec; owner: P1): "log in with your phone number".
// Cognito logs people in by email, so the app first asks which account a number belongs to.
// An unknown number gets a made-up username that looks the same (an HMAC of the number), so
// this never reveals which numbers have accounts; logging in with it just fails like a wrong
// password. Phone numbers are never logged.
import { createHmac } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { AccountLookupRequestSchema, type AccountLookup } from '@frostlink/shared';
import { CognitoPhoneDirectory, type PhoneDirectory } from '../adapters/cognito-phones.ts';

/** A UUID-shaped stand-in, stable per number, unguessable without the secret. */
export function standInUsername(phone: string, secret: string): string {
  const hex = createHmac('sha256', secret).update(phone).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${'89ab'[parseInt(hex.charAt(16), 16) % 4] ?? '8'}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function json(status: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    body: JSON.stringify(body),
  };
}

export function makeHandler(phones: PhoneDirectory, userPoolId: string, secret: string) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
    let raw: unknown;
    try {
      raw = JSON.parse(event.body ?? '');
    } catch {
      return json(400, { code: 'VALIDATION_FAILED', message: 'Send JSON', field: 'body' });
    }
    const parsed = AccountLookupRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return json(400, {
        code: 'VALIDATION_FAILED',
        message: 'Use the form +919876543210',
        field: 'body.phone',
      });
    }
    const phone = parsed.data.phone;
    const username =
      (await phones.usernameFor(userPoolId, phone)) ?? standInUsername(phone, secret);
    const result: AccountLookup = { username };
    return json(200, result);
  };
}

export const handler = makeHandler(
  new CognitoPhoneDirectory(),
  process.env.USER_POOL_ID ?? '',
  process.env.LOOKUP_SECRET ?? '',
);
