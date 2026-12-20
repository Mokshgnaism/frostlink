// Money in the person's own currency (21 Dec, at the humans' request). The currency comes from
// the country code of the phone number given at sign-up. Amounts are set by what ₹100 of
// everyday food buys locally, not by the exchange rate, so the food minimum means the same
// meal everywhere. Edit `hundredInr` to tune a country.

/** The smallest food order, in rupees' worth. */
export const FOOD_MINIMUM_INR = 100;
/** What a delivery partner earns per verified delivery, in rupees' worth. */
export const DELIVERY_FEE_INR = 50;

export interface LocalMoney {
  /** ISO 4217 code, e.g. INR, GBP. */
  currency: string;
  /** What ₹100 of everyday food costs there, in that currency. */
  hundredInr: number;
}

/** By calling code (no plus). Unlisted countries use DEFAULT_MONEY. */
const BY_DIAL_CODE: Record<string, LocalMoney> = {
  '91': { currency: 'INR', hundredInr: 100 },
  '1': { currency: 'USD', hundredInr: 3 },
  '44': { currency: 'GBP', hundredInr: 3 },
  '353': { currency: 'EUR', hundredInr: 3 },
  '49': { currency: 'EUR', hundredInr: 3 },
  '33': { currency: 'EUR', hundredInr: 3 },
  '39': { currency: 'EUR', hundredInr: 3 },
  '34': { currency: 'EUR', hundredInr: 3 },
  '31': { currency: 'EUR', hundredInr: 3 },
  '32': { currency: 'EUR', hundredInr: 3 },
  '43': { currency: 'EUR', hundredInr: 3 },
  '351': { currency: 'EUR', hundredInr: 3 },
  '30': { currency: 'EUR', hundredInr: 3 },
  '358': { currency: 'EUR', hundredInr: 3 },
  '41': { currency: 'CHF', hundredInr: 4 },
  '46': { currency: 'SEK', hundredInr: 35 },
  '47': { currency: 'NOK', hundredInr: 35 },
  '45': { currency: 'DKK', hundredInr: 25 },
  '48': { currency: 'PLN', hundredInr: 12 },
  '7': { currency: 'RUB', hundredInr: 250 },
  '90': { currency: 'TRY', hundredInr: 80 },
  '61': { currency: 'AUD', hundredInr: 4 },
  '64': { currency: 'NZD', hundredInr: 4 },
  '65': { currency: 'SGD', hundredInr: 4 },
  '60': { currency: 'MYR', hundredInr: 10 },
  '62': { currency: 'IDR', hundredInr: 25000 },
  '63': { currency: 'PHP', hundredInr: 120 },
  '66': { currency: 'THB', hundredInr: 70 },
  '84': { currency: 'VND', hundredInr: 45000 },
  '81': { currency: 'JPY', hundredInr: 450 },
  '82': { currency: 'KRW', hundredInr: 4000 },
  '86': { currency: 'CNY', hundredInr: 15 },
  '852': { currency: 'HKD', hundredInr: 25 },
  '886': { currency: 'TWD', hundredInr: 80 },
  '971': { currency: 'AED', hundredInr: 10 },
  '966': { currency: 'SAR', hundredInr: 10 },
  '974': { currency: 'QAR', hundredInr: 10 },
  '965': { currency: 'KWD', hundredInr: 1 },
  '973': { currency: 'BHD', hundredInr: 1 },
  '968': { currency: 'OMR', hundredInr: 1 },
  '92': { currency: 'PKR', hundredInr: 300 },
  '880': { currency: 'BDT', hundredInr: 150 },
  '977': { currency: 'NPR', hundredInr: 160 },
  '94': { currency: 'LKR', hundredInr: 500 },
  '975': { currency: 'BTN', hundredInr: 100 },
  '960': { currency: 'MVR', hundredInr: 40 },
  '27': { currency: 'ZAR', hundredInr: 45 },
  '234': { currency: 'NGN', hundredInr: 2500 },
  '254': { currency: 'KES', hundredInr: 300 },
  '20': { currency: 'EGP', hundredInr: 100 },
  '55': { currency: 'BRL', hundredInr: 15 },
  '52': { currency: 'MXN', hundredInr: 50 },
  '57': { currency: 'COP', hundredInr: 10000 },
  '56': { currency: 'CLP', hundredInr: 2500 },
  '51': { currency: 'PEN', hundredInr: 10 },
};

export const DEFAULT_MONEY: LocalMoney = { currency: 'USD', hundredInr: 3 };
const INDIA: LocalMoney = { currency: 'INR', hundredInr: 100 };

/** The money for a phone number like +919876543210 (longest matching calling code wins). */
export function moneyForPhone(phone: string | null | undefined): LocalMoney {
  const digits = (phone ?? '').replace(/^\+/, '');
  // No number (accounts made before 21 Dec): the pilot is in India.
  if (!digits) return INDIA;
  for (let length = 4; length >= 1; length -= 1) {
    const found = BY_DIAL_CODE[digits.slice(0, length)];
    if (found) return found;
  }
  return DEFAULT_MONEY;
}

/** A rupee amount turned into the same value locally, rounded to an amount people use. */
export function localAmount(inr: number, money: LocalMoney): number {
  const raw = (inr * money.hundredInr) / 100;
  if (raw >= 1000) return Math.round(raw / 50) * 50;
  if (raw >= 100) return Math.round(raw / 10) * 10;
  if (raw >= 10) return Math.round(raw);
  return Math.round(raw * 2) / 2; // halves, e.g. £1.5
}

export const foodMinimum = (money: LocalMoney) => localAmount(FOOD_MINIMUM_INR, money);
export const deliveryFee = (money: LocalMoney) => localAmount(DELIVERY_FEE_INR, money);
