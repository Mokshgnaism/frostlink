// The signed-in person's currency, from the phone number in their ID token (21 Dec), and how
// amounts are written ("₹650", "£3"). Prices in the app are set in rupees' worth and turned into
// the same value locally (packages/shared/src/money.ts).
import { localAmount, moneyForPhone, type LocalMoney } from '@frostlink/shared';
import { useQuery } from '@tanstack/react-query';
import { fetchAuthSession } from 'aws-amplify/auth';

async function myPhone(): Promise<string | null> {
  const session = await fetchAuthSession();
  const phone = session.tokens?.idToken?.payload.phone_number;
  return typeof phone === 'string' ? phone : null;
}

/** The phone number in the ID token (given at sign-up), or null for older accounts. */
export function useMyPhone(): string | null {
  const phone = useQuery({ queryKey: ['my-phone'], queryFn: myPhone, staleTime: Infinity });
  return phone.data ?? null;
}

export function useMyMoney(): LocalMoney {
  return moneyForPhone(useMyPhone());
}

export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

/** A rupee price shown in the person's own money. */
export function localPrice(inr: number, money: LocalMoney): string {
  return formatMoney(localAmount(inr, money), money.currency);
}
