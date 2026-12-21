// The top of Home, per role (21 Dec): what you've posted, delivered and paid for, your coins,
// and for managers what's waiting for them. Each number has a word under it (never colour alone).
import type { MyStats } from '@frostlink/shared';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Skeleton } from '../../components/ui/skeleton.tsx';
import type { useCurrentArea } from '../../lib/area.ts';
import { useMe, useVolunteers } from '../../lib/queries.ts';
import { formatMoney } from '../../lib/money.ts';
import {
  useAllPayouts,
  useAllRedemptions,
  useManagerProofs,
  useMyStats,
} from '../../lib/rewards-queries.ts';

function Tile({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="rounded-field bg-fog px-3.5 py-3">
      <p className="sign text-2xl leading-none">{value}</p>
      <p className="mt-1.5 text-sm text-haze">{label}</p>
    </div>
  );
}

function Panel({
  title,
  link,
  children,
}: {
  title: string;
  link?: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="rounded-group border border-mist p-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {link ? (
          <Link
            to={link.to}
            className="text-sm font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>
    </section>
  );
}

function ManagerPanel({ current }: { current: ReturnType<typeof useCurrentArea> }) {
  const { t } = useTranslation();
  const me = useMe();
  const areaId =
    current.areaId && (me.data?.role === 'ADMIN' || me.data?.managerOf.includes(current.areaId))
      ? current.areaId
      : (me.data?.managerOf[0] ?? null);
  const waiting = useVolunteers({ status: 'APPLICANT', ...(areaId ? { areaId } : {}) }, !!areaId);
  const gifts = useAllRedemptions();
  const videos = useManagerProofs();
  const payouts = useAllPayouts();
  const videosWaiting = videos.data?.items.length ?? 0;
  const payoutsWaiting = payouts.data?.items.filter((item) => item.state === 'PENDING').length ?? 0;
  const applicants = waiting.data?.pages.flatMap((page) => page.items).length ?? 0;
  const giftsWaiting = gifts.data?.items.filter((item) => item.state === 'PENDING').length ?? 0;
  return (
    <Panel title={t('roles.managerTitle')}>
      <Link to="/manage/volunteers" className="rounded-field bg-fog px-3.5 py-3 hover:bg-mist">
        <p className="sign text-2xl leading-none">{applicants}</p>
        <p className="mt-1.5 text-sm text-haze">{t('roles.toVerify')}</p>
      </Link>
      <Link to="/manage/gifts" className="rounded-field bg-fog px-3.5 py-3 hover:bg-mist">
        <p className="sign text-2xl leading-none">{giftsWaiting}</p>
        <p className="mt-1.5 text-sm text-haze">{t('roles.giftsToApprove')}</p>
      </Link>
      <Link to="/manage/videos" className="rounded-field bg-fog px-3.5 py-3 hover:bg-mist">
        <p className="sign text-2xl leading-none">{videosWaiting}</p>
        <p className="mt-1.5 text-sm text-haze">{t('roles.videosToCheck')}</p>
      </Link>
      <Link to="/manage/payouts" className="rounded-field bg-fog px-3.5 py-3 hover:bg-mist">
        <p className="sign text-2xl leading-none">{payoutsWaiting}</p>
        <p className="mt-1.5 text-sm text-haze">{t('roles.payoutsToPay')}</p>
      </Link>
    </Panel>
  );
}

export function RoleStats({ current }: { current: ReturnType<typeof useCurrentArea> }) {
  const { t } = useTranslation();
  const me = useMe();
  const stats = useMyStats();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';

  if (stats.isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full rounded-group" />
        <Skeleton className="h-28 w-full rounded-group" />
      </div>
    );
  }
  if (!stats.data) return null;
  const data: MyStats = stats.data;
  // Managers (and the admin) see only what's waiting for them; everyone else sees their own
  // delivery, helper and reporter boxes (21 Dec).
  if (isManager) {
    return (
      <div className="grid gap-3">
        <ManagerPanel current={current} />
      </div>
    );
  }
  return (
    <div className="grid gap-3 xl:grid-cols-2">
      {data.delivery ? (
        <Panel
          title={t('roles.deliveryTitle')}
          link={{
            to: '/wallet',
            label: t('roles.wallet', { amount: formatMoney(data.delivery.wallet, data.currency) }),
          }}
        >
          <Tile value={data.delivery.total} label={t('roles.totalOrders')} />
          <Tile value={data.delivery.successful} label={t('roles.successfulOrders')} />
          <Tile value={data.delivery.unsuccessful} label={t('roles.unsuccessfulOrders')} />
          <Tile
            value={
              data.delivery.rating !== null ? (
                <span>
                  {data.delivery.rating.toFixed(1)} <span aria-hidden="true">★</span>
                </span>
              ) : (
                0
              )
            }
            label={t('roles.rating', { count: data.delivery.ratings })}
          />
        </Panel>
      ) : null}

      <Panel title={t('roles.helperTitle')} link={{ to: '/gifts', label: t('roles.seeGifts') }}>
        <Tile value={data.helper.helped} label={t('roles.totalHelped')} />
        <Tile value={formatMoney(data.helper.spent, data.currency)} label={t('roles.moneySpent')} />
        <Tile value={data.coins} label={t('roles.coins')} />
        <Tile value={data.helper.waiting} label={t('roles.paymentsWaiting')} />
      </Panel>

      <Panel title={t('roles.reporterTitle')}>
        <Tile value={data.reporter.total} label={t('roles.totalPosts')} />
        <Tile value={data.reporter.successful} label={t('roles.successful')} />
        <Tile value={data.reporter.unsuccessful} label={t('roles.unsuccessful')} />
        <Tile value={data.reporter.open} label={t('roles.open')} />
      </Panel>
    </div>
  );
}
