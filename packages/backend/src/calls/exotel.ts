// Masked calls through Exotel (21 Dec, at the humans' request, like Swiggy). The customer and
// the delivery partner never see each other's real number: both see FrostLink's ExoPhone, and
// "Call" asks Exotel to ring the caller first, then connect them to the other person.
// Settings come from SSM, added by a human (never in code):
//   /frostlink/<stage>/exotel-sid        (String, the Exotel account SID)
//   /frostlink/<stage>/exotel-api-key    (String)
//   /frostlink/<stage>/exotel-api-token  (SecureString)
//   /frostlink/<stage>/exotel-caller-id  (String, the ExoPhone both sides see, e.g. 08047112233)
//   /frostlink/<stage>/exotel-subdomain  (String, optional: api.exotel.com or api.in.exotel.com)
// Until the first four exist, calling reports "not set up" and the app says so.
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';

export interface CallSettings {
  sid: string;
  apiKey: string;
  apiToken: string;
  callerId: string;
  subdomain: string;
}

export interface CallMasker {
  /** The masked number shown to both sides, or null until calling is set up. */
  callerId(): Promise<string | null>;
  /** Rings `from`, then connects them to `to`; both see only the masked number. */
  connect(from: string, to: string): Promise<void>;
}

export class ExotelCallMasker implements CallMasker {
  private cached: { at: number; value: CallSettings | null } | null = null;
  private readonly ssm = new SSMClient({});

  constructor(private readonly stage: string) {}

  async settings(): Promise<CallSettings | null> {
    if (this.cached && Date.now() - this.cached.at < 5 * 60 * 1000) return this.cached.value;
    const prefix = `/frostlink/${this.stage}/exotel-`;
    const names = ['sid', 'api-key', 'api-token', 'caller-id', 'subdomain'];
    const result = await this.ssm.send(
      new GetParametersCommand({ Names: names.map((name) => prefix + name), WithDecryption: true }),
    );
    const value = (name: string) =>
      result.Parameters?.find((parameter) => parameter.Name === prefix + name)?.Value?.trim() ||
      null;
    const sid = value('sid');
    const apiKey = value('api-key');
    const apiToken = value('api-token');
    const callerId = value('caller-id');
    const settings =
      sid && apiKey && apiToken && callerId
        ? { sid, apiKey, apiToken, callerId, subdomain: value('subdomain') ?? 'api.exotel.com' }
        : null;
    this.cached = { at: Date.now(), value: settings };
    return settings;
  }

  async callerId(): Promise<string | null> {
    return (await this.settings())?.callerId ?? null;
  }

  async connect(from: string, to: string): Promise<void> {
    const settings = await this.settings();
    if (!settings) throw new Error('Calling is not set up');
    const auth = Buffer.from(`${settings.apiKey}:${settings.apiToken}`).toString('base64');
    const response = await fetch(
      `https://${settings.subdomain}/v1/Accounts/${encodeURIComponent(settings.sid)}/Calls/connect`,
      {
        method: 'POST',
        headers: {
          authorization: `Basic ${auth}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          From: from,
          To: to,
          CallerId: settings.callerId,
          CallType: 'trans',
        }).toString(),
      },
    );
    // Never log the numbers; the status is enough to see what went wrong.
    if (!response.ok) throw new Error(`Exotel refused the call (${String(response.status)})`);
  }
}

/** A masker for tests: records the calls instead of ringing anyone. */
export class FakeCallMasker implements CallMasker {
  readonly calls: { from: string; to: string }[] = [];
  constructor(private readonly number: string | null = '08047112233') {}
  callerId(): Promise<string | null> {
    return Promise.resolve(this.number);
  }
  connect(from: string, to: string): Promise<void> {
    if (!this.number) return Promise.reject(new Error('Calling is not set up'));
    this.calls.push({ from, to });
    return Promise.resolve();
  }
}
