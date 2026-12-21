// Gift requests for managers (21 Dec): hand the gift over and approve, or refuse (coins return).
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAllRedemptions, useDecideRedemption } from '../../lib/rewards-queries.ts';
import { formatDate } from '../../lib/time.ts';
import { CLAIM_TONE } from '../gifts/gifts-page.tsx';

export function GiftsQueuePage() {
  const { t } = useTranslation();
  const toast = useToast();
  const list = useAllRedemptions();
  const decide = useDecideRedemption();
  const items = list.data?.items ?? [];
  const pending = items.filter((item) => item.state === 'PENDING');
  const done = items.filter((item) => item.state !== 'PENDING');

  return (
    <Screen tabs back="/" title={t('gifts.queueTitle')}>
      <div className="max-w-3xl">
        <p className="text-haze">{t('gifts.queueBody')}</p>
        {decide.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(decide.error))}
            </Notice>
          </div>
        ) : null}
        {list.isPending ? (
          <ListSkeleton rows={3} />
        ) : list.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(list.error))}
            </Notice>
          </div>
        ) : (
          <>
            <h2 className="sign mt-6 text-xl">{t('gifts.waiting', { count: pending.length })}</h2>
            {pending.length === 0 ? (
              <p className="mt-2 text-haze">{t('gifts.noneWaiting')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-mist border-y border-mist">
                {pending.map((claim) => (
                  <li key={claim.redemptionId} className="flex flex-wrap items-center gap-3 py-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t(`gifts.items.${claim.giftId}.name`)}</p>
                      <p className="text-sm text-haze">
                        {t('gifts.claimedBy', {
                          name: claim.person.displayName || t('missions.someone'),
                          date: formatDate(claim.requestedAt),
                          coins: claim.coins,
                        })}
                      </p>
                    </div>
                    <Button
                      variant="lit"
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate(
                          { redemptionId: claim.redemptionId, approve: true },
                          {
                            onSuccess: () => {
                              toast(t('gifts.approved'));
                            },
                          },
                        );
                      }}
                    >
                      {t('gifts.approve')}
                    </Button>
                    <Button
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate(
                          { redemptionId: claim.redemptionId, approve: false },
                          {
                            onSuccess: () => {
                              toast(t('gifts.refused'));
                            },
                          },
                        );
                      }}
                    >
                      {t('gifts.refuse')}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {done.length > 0 ? (
              <>
                <h2 className="sign mt-8 text-xl">{t('gifts.decided')}</h2>
                <ul className="mt-3 divide-y divide-mist border-y border-mist">
                  {done.map((claim) => (
                    <li key={claim.redemptionId} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold">{t(`gifts.items.${claim.giftId}.name`)}</p>
                        <p className="text-sm text-haze">
                          {claim.person.displayName || t('missions.someone')}
                        </p>
                      </div>
                      <StatusBadge tone={CLAIM_TONE[claim.state]}>
                        {t(`gifts.state.${claim.state}`)}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </>
        )}
      </div>
    </Screen>
  );
}
