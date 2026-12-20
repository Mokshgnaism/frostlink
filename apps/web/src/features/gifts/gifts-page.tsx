// Gifts (21 Dec): spend coins earned for confirmed help. A manager approves each claim and hands
// the gift over; a refused claim gives the coins back.
import { GIFTS, type RedemptionState } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { StatusBadge, type Tone } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useMyRedemptions, useMyStats, useRedeem } from '../../lib/rewards-queries.ts';
import { formatDate } from '../../lib/time.ts';

export const CLAIM_TONE: Record<RedemptionState, Tone> = {
  PENDING: 'waiting',
  APPROVED: 'ok',
  REJECTED: 'stopped',
};

export function GiftsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const stats = useMyStats();
  const claims = useMyRedemptions();
  const redeem = useRedeem();
  const coins = stats.data?.coins ?? 0;

  return (
    <Screen tabs title={t('gifts.title')}>
      <div className="max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-group border border-mist p-5">
          <div>
            <p className="text-sm text-haze">{t('gifts.yourCoins')}</p>
            <p className="sign text-[2.75rem] leading-none">{stats.isPending ? '…' : coins}</p>
          </div>
          <p className="max-w-sm text-sm text-haze">{t('gifts.howToEarn')}</p>
        </div>

        {redeem.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(redeem.error))}
            </Notice>
          </div>
        ) : null}

        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {GIFTS.map((gift) => {
            const enough = coins >= gift.coins;
            const share = Math.min(100, Math.round((coins / gift.coins) * 100));
            return (
              <li key={gift.giftId} className="flex flex-col rounded-group border border-mist p-4">
                <p className="sign text-xl">{t(`gifts.items.${gift.giftId}.name`)}</p>
                <p className="mt-1 text-sm text-haze">{t(`gifts.items.${gift.giftId}.about`)}</p>
                <p className="mt-3 font-semibold">{t('gifts.price', { coins: gift.coins })}</p>
                <div
                  className="mt-2 h-2 overflow-hidden rounded-full bg-mist"
                  role="progressbar"
                  aria-label={t('gifts.progress', { have: coins, need: gift.coins })}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={share}
                >
                  <div
                    className="h-full rounded-full bg-lamp"
                    style={{ width: `${String(share)}%` }}
                  />
                </div>
                <p className="mt-1 text-sm text-haze">
                  {enough
                    ? t('gifts.enough')
                    : t('gifts.moreNeeded', { count: gift.coins - coins })}
                </p>
                <Button
                  variant={enough ? 'lit' : 'quiet'}
                  className="mt-3"
                  disabled={!enough || redeem.isPending}
                  onClick={() => {
                    redeem.mutate(gift.giftId, {
                      onSuccess: () => {
                        toast(t('gifts.claimed'));
                      },
                    });
                  }}
                >
                  {t('gifts.claim')}
                </Button>
              </li>
            );
          })}
        </ul>

        <h2 className="sign mt-10 text-xl">{t('gifts.myClaims')}</h2>
        {claims.isPending ? (
          <ListSkeleton rows={2} />
        ) : (claims.data?.items.length ?? 0) === 0 ? (
          <p className="mt-2 text-haze">{t('gifts.noClaims')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-mist border-y border-mist">
            {claims.data?.items.map((claim) => (
              <li key={claim.redemptionId} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t(`gifts.items.${claim.giftId}.name`)}</p>
                  <p className="text-sm text-haze">
                    {t('gifts.claimedOn', {
                      date: formatDate(claim.requestedAt),
                      coins: claim.coins,
                    })}
                  </p>
                </div>
                <StatusBadge tone={CLAIM_TONE[claim.state]}>
                  {t(`gifts.state.${claim.state}`)}
                </StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Screen>
  );
}
