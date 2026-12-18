// Signs in seeded test accounts and calls the deployed API. For scripts/smoke-* and
// scripts/scenarios (P3). Dev only: uses the test app client's admin password sign-in. Owner: P1.
import { randomUUID } from 'node:crypto';
import {
  AdminInitiateAuthCommand,
  CognitoIdentityProviderClient,
} from '@aws-sdk/client-cognito-identity-provider';
import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { TEST_ACCOUNTS, testPasswordParameter } from './test-accounts.ts';

export interface ApiResponse<T = unknown> {
  status: number;
  body: T;
  headers: Headers;
}

const ssm = new SSMClient({});
const cognito = new CognitoIdentityProviderClient({});

export async function ssmParameter(name: string): Promise<string> {
  const result = await ssm.send(new GetParameterCommand({ Name: name, WithDecryption: true }));
  if (!result.Parameter?.Value) throw new Error(`SSM parameter ${name} is empty`);
  return result.Parameter.Value;
}

export class ApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly idToken: string,
  ) {}

  async request<T = unknown>(
    method: string,
    path: string,
    body?: unknown,
    /** A key to reuse, or null to send none. Default: a new key for every write. */
    idempotencyKey?: string | null,
  ): Promise<ApiResponse<T>> {
    const headers: Record<string, string> = { authorization: `Bearer ${this.idToken}` };
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      const key = idempotencyKey === undefined ? randomUUID() : idempotencyKey;
      if (key !== null) headers['idempotency-key'] = key;
    }
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : null) as T,
      headers: response.headers,
    };
  }

  get<T = unknown>(path: string): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path);
  }

  post<T = unknown>(path: string, body: unknown): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, body);
  }

  put<T = unknown>(path: string, body: unknown): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, body);
  }
}

/** Signs in test accounts by key (see test-accounts.ts) and returns an API client for each. */
export async function testClients(
  stage: string,
  keys: string[],
): Promise<{ baseUrl: string; clients: Record<string, ApiClient> }> {
  const [baseUrl, userPoolId, clientId, password] = await Promise.all([
    ssmParameter(`/frostlink/${stage}/core-api-url`),
    ssmParameter(`/frostlink/${stage}/user-pool-id`),
    ssmParameter(`/frostlink/${stage}/test-client-id`),
    ssmParameter(testPasswordParameter(stage)),
  ]);
  const clients: Record<string, ApiClient> = {};
  for (const key of keys) {
    const account = TEST_ACCOUNTS.find((candidate) => candidate.key === key);
    if (!account) throw new Error(`Unknown test account ${key}`);
    const result = await cognito.send(
      new AdminInitiateAuthCommand({
        UserPoolId: userPoolId,
        ClientId: clientId,
        AuthFlow: 'ADMIN_USER_PASSWORD_AUTH',
        AuthParameters: { USERNAME: account.email, PASSWORD: password },
      }),
    );
    const idToken = result.AuthenticationResult?.IdToken;
    if (!idToken) throw new Error(`No ID token for ${key}`);
    clients[key] = new ApiClient(baseUrl, idToken);
  }
  return { baseUrl, clients };
}
