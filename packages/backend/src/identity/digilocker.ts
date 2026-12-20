// DigiLocker (MeriPehchaan Requester API v2.4) for account verification (21 Dec). Off until a
// human registers FrostLink on the DigiLocker Partner Portal and adds, in SSM Parameter Store:
//   /frostlink/<stage>/digilocker-client-id       (String)
//   /frostlink/<stage>/digilocker-client-secret   (SecureString)
//   /frostlink/<stage>/digilocker-redirect-uri    (String; exactly as registered, e.g.
//                                                  https://<app>/verify/digilocker)
//   /frostlink/<stage>/digilocker-base-url        (String, optional; default production)
// The browser only ever sees DigiLocker's own sign-in page; the code is exchanged here, with the
// secret and the PKCE verifier, and the token is used once and dropped.
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';

export const DIGILOCKER_PRODUCTION = 'https://digilocker.meripehchaan.gov.in/public';

export interface DigiLockerSettings {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  baseUrl: string;
}

export interface DigiLockerAccount {
  accessToken: string;
  /** DigiLocker's own account ID; FrostLink stores only a hash of it. */
  digilockerId: string;
  name: string | null;
  /** e-Aadhaar is linked to this DigiLocker account. */
  eaadhaar: boolean;
}

export interface IdentityProvider {
  settings(): Promise<DigiLockerSettings | null>;
  exchange(
    settings: DigiLockerSettings,
    code: string,
    verifier: string,
  ): Promise<DigiLockerAccount>;
  /** The doctype codes of the person's issued documents, e.g. ["PANCR", "DRVLC"]. */
  issuedDocTypes(settings: DigiLockerSettings, accessToken: string): Promise<string[]>;
}

/** The DigiLocker sign-in page for this request (no network call). */
export function authorizeUrl(
  settings: DigiLockerSettings,
  state: string,
  codeChallenge: string,
): string {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: settings.clientId,
    redirect_uri: settings.redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    // Shown on DigiLocker's consent screen: letters, numbers, spaces and underscores only.
    purpose: 'Account verification',
    service_name: 'FrostLink winter help',
  });
  return `${settings.baseUrl}/oauth2/1/authorize?${query.toString()}`;
}

export class SsmDigiLocker implements IdentityProvider {
  private cached: { at: number; value: DigiLockerSettings | null } | null = null;
  private readonly ssm = new SSMClient({});

  constructor(private readonly stage: string) {}

  async settings(): Promise<DigiLockerSettings | null> {
    if (this.cached && Date.now() - this.cached.at < 5 * 60 * 1000) return this.cached.value;
    const prefix = `/frostlink/${this.stage}/digilocker-`;
    const result = await this.ssm.send(
      new GetParametersCommand({
        Names: ['client-id', 'client-secret', 'redirect-uri', 'base-url'].map(
          (name) => `${prefix}${name}`,
        ),
        WithDecryption: true,
      }),
    );
    const value = (name: string) =>
      result.Parameters?.find(
        (parameter) => parameter.Name === `${prefix}${name}`,
      )?.Value?.trim() || null;
    const clientId = value('client-id');
    const clientSecret = value('client-secret');
    const redirectUri = value('redirect-uri');
    const settings =
      clientId && clientSecret && redirectUri
        ? {
            clientId,
            clientSecret,
            redirectUri,
            baseUrl: value('base-url') ?? DIGILOCKER_PRODUCTION,
          }
        : null;
    this.cached = { at: Date.now(), value: settings };
    return settings;
  }

  async exchange(settings: DigiLockerSettings, code: string, verifier: string) {
    const response = await fetch(`${settings.baseUrl}/oauth2/1/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        grant_type: 'authorization_code',
        client_id: settings.clientId,
        client_secret: settings.clientSecret,
        redirect_uri: settings.redirectUri,
        code_verifier: verifier,
      }).toString(),
    });
    if (!response.ok) throw new Error(`DigiLocker token failed: ${String(response.status)}`);
    const body = (await response.json()) as {
      access_token?: string;
      digilockerid?: string;
      name?: string;
      eaadhaar?: string;
    };
    if (!body.access_token || !body.digilockerid) throw new Error('DigiLocker token incomplete');
    return {
      accessToken: body.access_token,
      digilockerId: body.digilockerid,
      name: body.name ?? null,
      eaadhaar: body.eaadhaar === 'Y',
    };
  }

  async issuedDocTypes(settings: DigiLockerSettings, accessToken: string) {
    const response = await fetch(`${settings.baseUrl}/oauth2/2/files/issued`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error(`DigiLocker issued files failed: ${String(response.status)}`);
    const body = (await response.json()) as { items?: { doctype?: string }[] };
    return (body.items ?? []).map((item) => item.doctype ?? '').filter(Boolean);
  }
}

/** For tests. */
export class FakeDigiLocker implements IdentityProvider {
  constructor(
    private readonly configured: DigiLockerSettings | null,
    private readonly account: Omit<DigiLockerAccount, 'accessToken'>,
    private readonly docTypes: string[],
  ) {}

  settings() {
    return Promise.resolve(this.configured);
  }

  exchange(_settings: DigiLockerSettings, code: string) {
    if (code !== 'good-code') return Promise.reject(new Error('bad code'));
    return Promise.resolve({ ...this.account, accessToken: 'token' });
  }

  issuedDocTypes() {
    return Promise.resolve(this.docTypes);
  }
}
