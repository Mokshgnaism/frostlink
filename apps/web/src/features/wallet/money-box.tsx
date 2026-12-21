// Payments by year and month (21 Dec; moved from Profile to Wallet). A year list (down arrow)
// picks the year, this year by default: this year shows January to now, earlier years all 12
// months. Each row: the month (or year) with the coins under it on the left; earned and spent on
// the right, in the person's currency.
import type { MonthMoney } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronIcon } from '../../components/ui/icons.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { errorKey } from '../../lib/api.ts';
import { formatMoney } from '../../lib/money.ts';
import { useMoneySummary } from '../../lib/rewards-queries.ts';

type Totals = Omit<MonthMoney, 'month'>;

function Row({
  title,
  totals,
  currency,
  strong = false,
}: {
  title: React.ReactNode;
  totals: Totals;
  currency: string;
  strong?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <span className="min-w-0">
        <span className={`block ${strong ? 'sign text-xl' : 'font-semibold'}`}>{title}</span>
        <span className="block text-sm text-haze">
          {t('profile.coins', { count: totals.coins })}
        </span>
      </span>
      <span className="shrink-0 text-right text-sm leading-snug">
        <span className="block font-semibold text-ice">
          {t('profile.earned', { amount: formatMoney(totals.earned, currency) })}
        </span>
        <span className="block">
          {t('profile.spent', { amount: formatMoney(totals.spent, currency) })}
        </span>
      </span>
    </>
  );
}

export function MoneyBox() {
  const { t, i18n } = useTranslation();
  const summary = useMoneySummary();
  const now = new Date();
  const thisYear = now.getFullYear();
  const [year, setYear] = useState<number>(thisYear);
  const monthName = (yearValue: number, month: number) =>
    new Intl.DateTimeFormat(i18n.language || 'en', { month: 'long', year: 'numeric' }).format(
      new Date(Date.UTC(yearValue, month - 1, 15)),
    );
  const data = summary.data;
  const chosen =
    data?.years.find((item) => item.year === year) ??
    data?.years.find((item) => item.year === thisYear) ??
    data?.years[0] ??
    null;
  // This year: January up to this month. Earlier years: all 12 months. Newest first.
  const months = chosen
    ? chosen.months
        .filter((month) => chosen.year < thisYear || month.month <= now.getMonth() + 1)
        .reverse()
    : [];

  return (
    <section className="rounded-group border border-mist p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="sign text-xl">{t('profile.paymentsTitle')}</h2>
        {data && data.years.length > 0 ? (
          <label className="relative">
            <span className="sr-only">{t('profile.chooseYear')}</span>
            <select
              value={chosen?.year ?? thisYear}
              onChange={(event) => {
                setYear(Number(event.target.value));
              }}
              className="min-h-11 appearance-none rounded-field border-2 border-mist bg-night py-1 pr-10 pl-3 font-semibold text-frost"
            >
              {data.years.map((item) => (
                <option key={item.year} value={item.year}>
                  {item.year}
                </option>
              ))}
            </select>
            <ChevronIcon
              size={18}
              className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rotate-90 text-haze"
            />
          </label>
        ) : null}
      </div>
      {summary.isPending ? (
        <ListSkeleton rows={2} />
      ) : !data ? (
        <p className="mt-2 text-haze">{t(errorKey(summary.error))}</p>
      ) : chosen ? (
        <>
          <div className="mt-3 flex items-center justify-between gap-4 rounded-field bg-fog px-4 py-3">
            <Row
              title={t('profile.yearTotal', { year: chosen.year })}
              totals={chosen}
              currency={data.currency}
              strong
            />
          </div>
          <ul className="mt-3 divide-y divide-mist">
            {months.map((month) => (
              <li key={month.month} className="flex items-center justify-between gap-4 py-3">
                <Row
                  title={monthName(chosen.year, month.month)}
                  totals={month}
                  currency={data.currency}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
