// Payments by year and month (21 Dec; moved from Profile to Wallet). Tap a year for its 12
// months. Each row: the month (or year) with the coins under it on the left; earned and spent on
// the right, in the person's currency.
import type { MonthMoney } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextButton } from '../../components/ui/button.tsx';
import { BackIcon, ChevronIcon } from '../../components/ui/icons.tsx';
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
  const [year, setYear] = useState<number | null>(null);
  const monthName = (yearValue: number, month: number) =>
    new Intl.DateTimeFormat(i18n.language || 'en', { month: 'long', year: 'numeric' }).format(
      new Date(Date.UTC(yearValue, month - 1, 15)),
    );
  const data = summary.data;
  const chosen = data?.years.find((item) => item.year === year) ?? null;

  return (
    <section className="rounded-group border border-mist p-4 sm:p-5">
      <h2 className="sign text-xl">{t('profile.paymentsTitle')}</h2>
      {summary.isPending ? (
        <ListSkeleton rows={2} />
      ) : !data ? (
        <p className="mt-2 text-haze">{t(errorKey(summary.error))}</p>
      ) : chosen ? (
        <>
          <TextButton
            onClick={() => {
              setYear(null);
            }}
          >
            <BackIcon size={18} /> {t('profile.allYears')}
          </TextButton>
          <div className="mt-2 flex items-center justify-between gap-4 rounded-field bg-fog px-4 py-3">
            <Row
              title={t('profile.yearTotal', { year: chosen.year })}
              totals={chosen}
              currency={data.currency}
              strong
            />
          </div>
          <ul className="mt-3 divide-y divide-mist">
            {[...chosen.months].reverse().map((month) => (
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
      ) : (
        <>
          <p className="mt-1 text-sm text-haze">{t('profile.paymentsBody')}</p>
          <ul className="mt-3 space-y-2">
            {data.years.map((item) => (
              <li key={item.year}>
                <button
                  type="button"
                  onClick={() => {
                    setYear(item.year);
                  }}
                  className="flex w-full items-center justify-between gap-4 rounded-field bg-fog px-4 py-3 text-left transition-colors hover:bg-mist"
                >
                  <Row
                    title={
                      <span className="inline-flex items-center gap-2">
                        {item.year}
                        <ChevronIcon size={18} className="text-haze" />
                      </span>
                    }
                    totals={item}
                    currency={data.currency}
                    strong
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
