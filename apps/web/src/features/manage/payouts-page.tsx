// Payouts for managers (21 Dec): pay the delivery partner by UPI, then mark it paid; refusing
// puts the money back in their wallet.
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { formatMoney } from '../../lib/money.ts';
import { useAllPayouts, useDecidePayout } from '../../lib/rewards-queries.ts';
import { formatDate } from '../../lib/time.ts';

const TONE = { PENDING: 'waiting', PAID: 'ok', REFUSED: 'stopped' } as const;

export function PayoutsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const list = useAllPayouts();
  const decide = useDecidePayout();
  const items = list.data?.items ?? [];

  return (
    <Screen tabs back="/" title={t('wallet.payoutsTitle')}>
      <div className="max-w-3xl">
        <p className="text-haze">{t('wallet.payoutsBody')}</p>
        {decide.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(decide.error))}
            </Notice>
          </div>
        ) : null}
        {list.isPending ? (
          <ListSkeleton rows={3} />
        ) : items.length === 0 ? (
          <p className="mt-6 text-haze">{t('wallet.noPayouts')}</p>
        ) : (
          <ul className="mt-6 divide-y divide-mist border-y border-mist">
            {items.map((payout) => (
              <li key={payout.payoutId} className="flex flex-wrap items-center gap-3 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {formatMoney(payout.amount, payout.currency)}{' '}
                    <span className="font-normal text-haze">
                      {t('wallet.toUpi', {
                        name: payout.person.displayName || t('missions.someone'),
                        upi: payout.upiId,
                      })}
                    </span>
                  </p>
                  <p className="text-sm text-haze">{formatDate(payout.requestedAt)}</p>
                </div>
                {payout.state === 'PENDING' ? (
                  <>
                    <Button
                      variant="lit"
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate(
                          { payoutId: payout.payoutId, paid: true },
                          {
                            onSuccess: () => {
                              toast(t('wallet.markedPaid'));
                            },
                          },
                        );
                      }}
                    >
                      {t('wallet.markPaid')}
                    </Button>
                    <Button
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate({ payoutId: payout.payoutId, paid: false });
                      }}
                    >
                      {t('wallet.refuse')}
                    </Button>
                  </>
                ) : (
                  <StatusBadge tone={TONE[payout.state]}>
                    {t(`wallet.payoutState.${payout.state}`)}
                  </StatusBadge>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Screen>
  );
}
