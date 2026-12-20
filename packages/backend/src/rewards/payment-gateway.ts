// Taking a helper's payment (added 21 Dec). Razorpay and UPI are built but stay off until their
// settings exist in SSM Parameter Store (never in code):
//   /frostlink/<stage>/razorpay-key-id      (String)
//   /frostlink/<stage>/razorpay-key-secret  (SecureString)
//   /frostlink/<stage>/upi-id               (String, FrostLink's UPI ID for collecting)
// With none set, payments run in TEST mode: recorded, clearly labelled, no money moves.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';

export interface PaymentSettings {
  razorpay: { keyId: string; keySecret: string } | null;
  upiId: string | null;
}

export interface PaymentGateway {
  settings(): Promise<PaymentSettings>;
  /** A Razorpay order for this many minor units (paise, cents). */
  createOrder(amountMinor: number, currency: string, receipt: string): Promise<string>;
  /** Razorpay's checkout signature: HMAC-SHA256(orderId|paymentId, key secret). */
  signatureValid(orderId: string, paymentId: string, signature: string): Promise<boolean>;
}

export function razorpaySignature(orderId: string, paymentId: string, secret: string): string {
  return createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
}

export class SsmPaymentGateway implements PaymentGateway {
  private cached: { at: number; value: PaymentSettings } | null = null;
  private readonly ssm = new SSMClient({});

  constructor(private readonly stage: string) {}

  async settings(): Promise<PaymentSettings> {
    if (this.cached && Date.now() - this.cached.at < 5 * 60 * 1000) return this.cached.value;
    const prefix = `/frostlink/${this.stage}/`;
    const result = await this.ssm.send(
      new GetParametersCommand({
        Names: [`${prefix}razorpay-key-id`, `${prefix}razorpay-key-secret`, `${prefix}upi-id`],
        WithDecryption: true,
      }),
    );
    const value = (name: string) =>
      result.Parameters?.find(
        (parameter) => parameter.Name === `${prefix}${name}`,
      )?.Value?.trim() || null;
    const keyId = value('razorpay-key-id');
    const keySecret = value('razorpay-key-secret');
    const settings: PaymentSettings = {
      razorpay: keyId && keySecret ? { keyId, keySecret } : null,
      upiId: value('upi-id'),
    };
    this.cached = { at: Date.now(), value: settings };
    return settings;
  }

  async createOrder(amountMinor: number, currency: string, receipt: string): Promise<string> {
    const razorpay = (await this.settings()).razorpay;
    if (!razorpay) throw new Error('Razorpay is not configured');
    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(`${razorpay.keyId}:${razorpay.keySecret}`).toString('base64')}`,
      },
      body: JSON.stringify({ amount: amountMinor, currency, receipt }),
    });
    if (!response.ok) throw new Error(`Razorpay order failed: ${String(response.status)}`);
    const body = (await response.json()) as { id?: string };
    if (!body.id) throw new Error('Razorpay order has no id');
    return body.id;
  }

  async signatureValid(orderId: string, paymentId: string, signature: string): Promise<boolean> {
    const razorpay = (await this.settings()).razorpay;
    if (!razorpay) return false;
    const expected = Buffer.from(razorpaySignature(orderId, paymentId, razorpay.keySecret));
    const given = Buffer.from(signature);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }
}

/** For tests: fixed settings, and orders numbered in sequence. */
export class FakePaymentGateway implements PaymentGateway {
  private orders = 0;

  constructor(private readonly configured: PaymentSettings = { razorpay: null, upiId: null }) {}

  settings() {
    return Promise.resolve(this.configured);
  }

  createOrder() {
    this.orders += 1;
    return Promise.resolve(`order_${String(this.orders)}`);
  }

  signatureValid(orderId: string, paymentId: string, signature: string) {
    const secret = this.configured.razorpay?.keySecret ?? '';
    return Promise.resolve(razorpaySignature(orderId, paymentId, secret) === signature);
  }
}
