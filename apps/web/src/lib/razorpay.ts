// Razorpay Checkout (21 Dec). The script loads only when someone pays with Razorpay, and only
// once the server has Razorpay keys (until then payments run in test mode and this never runs).
// Resolves with what the server needs to check the payment's signature.
import type { PaymentStart } from '@frostlink/shared';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: () => void): void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let loading: Promise<RazorpayConstructor> | null = null;

function loadScript(): Promise<RazorpayConstructor> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const found = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
      if (found) resolve(found);
      else reject(new Error('Razorpay did not load'));
    };
    script.onerror = () => {
      loading = null;
      reject(new Error('Razorpay did not load'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export async function openRazorpay(
  start: Extract<PaymentStart, { mode: 'RAZORPAY' }>,
  description: string,
): Promise<{ orderId: string; paymentId: string; signature: string }> {
  const Razorpay = await loadScript();
  return new Promise((resolve, reject) => {
    const checkout = new Razorpay({
      key: start.keyId,
      order_id: start.orderId,
      amount: start.amountMinor,
      currency: start.currency,
      name: 'FrostLink',
      description,
      theme: { color: '#f5b041' },
      handler: (response: RazorpayResponse) => {
        resolve({
          orderId: response.razorpay_order_id,
          paymentId: response.razorpay_payment_id,
          signature: response.razorpay_signature,
        });
      },
      modal: {
        ondismiss: () => {
          reject(new Error('cancelled'));
        },
      },
    });
    checkout.on('payment.failed', () => {
      reject(new Error('failed'));
    });
    checkout.open();
  });
}
