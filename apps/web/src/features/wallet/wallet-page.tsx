// Wallet (21 Dec): everyone's payments by year and month; for delivery partners also the fees
// from verified deliveries, their UPI ID, and payout requests a manager pays and marks paid.
import { UpiIdSchema } from '@frostlink/shared';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/fields.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { formatMoney } from '../../lib/money.ts';
import { useMe } from '../../lib/queries.ts';
import { useRequestPayout, useSetUpi, useWallet } from '../../lib/rewards-queries.ts';
import { MoneyBox } from './money-box.tsx';
import { formatDate } from '../../lib/time.ts';

const PAYOUT_TONE = { PENDING: 'waiting', PAID: 'ok', REFUSED: 'stopped' } as const;

export function WalletPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const wallet = useWallet();
  const setUpi = useSetUpi();
  const payout = useRequestPayout();
  const [upi, setUpiText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = wallet.data;
  // Balance, UPI ID and payouts are for delivery partners (anyone a manager approved).
  const me = useMe();
  const isPartner = Boolean(me.data?.volunteer?.approval);
  const upiValue = upi ?? data?.upiId ?? '';

  function onSaveUpi(event: SyntheticEvent) {
    event.preventDefault();
    if (!UpiIdSchema.safeParse(upiValue).success) {
      setError(t('wallet.upiInvalid'));
      return;
    }
    setUpi.mutate(upiValue.trim(), {
      onSuccess: () => {
        toast(t('wallet.upiSaved'));
        setUpiText(null);
      },
      onError: (failure) => {
        setError(t(errorKey(failure)));
      },
    });
  }

  return (
    <Screen tabs title={t('wallet.title')}>
      <div className="max-w-3xl space-y-8">
        <MoneyBox />
        {!isPartner ? null : wallet.isPending ? (
          <ListSkeleton rows={3} />
        ) : wallet.error || !data ? (
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(wallet.error))}
          </Notice>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 rounded-group border border-mist p-5">
              <div>
                <p className="text-sm text-haze">{t('wallet.balance')}</p>
                <p className="sign text-[2.75rem] leading-none">
                  {formatMoney(data.balance, data.currency)}
                </p>
              </div>
              <Button
                variant="lit"
                disabled={data.balance <= 0 || !data.upiId || payout.isPending}
                onClick={() => {
                  payout.mutate(undefined, {
                    onSuccess: () => {
                      toast(t('wallet.payoutRequested'));
                    },
                  });
                }}
              >
                {t('wallet.requestPayout')}
              </Button>
            </div>
            <p className="mt-2 text-sm text-haze">{t('wallet.howItWorks')}</p>
            {payout.error ? (
              <div className="mt-3">
                <Notice tone="danger" icon={<WarningIcon />}>
                  {t(errorKey(payout.error))}
                </Notice>
              </div>
            ) : null}

            <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={onSaveUpi} noValidate>
              <div className="min-w-0 flex-1">
                <TextField
                  label={t('wallet.upiLabel')}
                  placeholder="name@okaxis"
                  autoComplete="off"
                  value={upiValue}
                  onChange={(event) => {
                    setUpiText(event.target.value);
                    setError(null);
                  }}
                  error={error ?? undefined}
                />
              </div>
              <Button type="submit" disabled={setUpi.isPending}>
                {t('wallet.saveUpi')}
              </Button>
            </form>

            <h2 className="sign mt-10 text-xl">{t('wallet.history')}</h2>
            {data.entries.length === 0 ? (
              <p className="mt-2 text-haze">{t('wallet.noHistory')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-mist border-y border-mist">
                {data.entries.map((entry) => (
                  <li key={entry.entryId} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {entry.type === 'EARNED' ? t('wallet.earned') : t('wallet.payout')}
                      </p>
                      <p className="text-sm text-haze">{formatDate(entry.at)}</p>
                    </div>
                    <p className="sign text-lg">
                      {entry.type === 'EARNED' ? '+' : '−'}
                      {formatMoney(entry.amount, entry.currency)}
                    </p>
                    {entry.state ? (
                      <StatusBadge tone={PAYOUT_TONE[entry.state]}>
                        {t(`wallet.payoutState.${entry.state}`)}
                      </StatusBadge>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Screen>
  );
}
