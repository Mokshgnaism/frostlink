// Orders (21 Dec): delivery partners see the help requests offered to them. "Pick up" accepts
// one; it then leaves Current orders and shows under Picked up, which links to the request page
// (arrival time, delivered, video). Only rounded distances are shown (SAF-3).
import type { IncidentSummary } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link, Navigate } from 'react-router';
import { TypeSign } from '../../components/report-plate.tsx';
import { Button } from '../../components/ui/button.tsx';
import { ChevronIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAccept, useDecline } from '../../lib/incident-queries.ts';
import { useOrders } from '../../lib/orders.ts';
import { useMe } from '../../lib/queries.ts';
import { formatTime } from '../../lib/time.ts';
import { IncidentStateBadge } from '../incidents/incident-page.tsx';
import { DutyCard } from '../volunteer/duty-status.tsx';

function OrderDetails({ order }: { order: IncidentSummary }) {
  const { t } = useTranslation();
  return (
    <div className="min-w-0 flex-1">
      <p className="font-semibold">{t(`category.${order.category}`)}</p>
      <p className="text-sm text-haze">
        {order.roughDistanceM != null
          ? t('incident.distance', { km: (order.roughDistanceM / 1000).toFixed(1) })
          : t('incidents.reportedAt', { time: formatTime(order.createdAt) })}
      </p>
      {order.needBy ? (
        <p className="text-sm text-haze">
          {t('orders.needBy', { time: formatTime(order.needBy) })}
        </p>
      ) : null}
    </div>
  );
}

function CurrentOrder({ order }: { order: IncidentSummary }) {
  const { t } = useTranslation();
  const accept = useAccept(order.incidentId);
  const decline = useDecline(order.incidentId);
  const busy = accept.isPending || decline.isPending;
  const error = accept.error ?? decline.error;
  return (
    <li className="px-4 py-3">
      <div className="flex min-h-12 items-center gap-3">
        <TypeSign type={order.type} size="sm" />
        <OrderDetails order={order} />
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <Button
            disabled={busy}
            onClick={() => {
              decline.mutate(undefined);
            }}
          >
            {t('orders.reject')}
          </Button>
          <Button
            variant="lit"
            disabled={busy}
            onClick={() => {
              accept.mutate({});
            }}
          >
            {accept.isPending ? t('orders.picking') : t('orders.pickUp')}
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-semibold text-ember">
          <WarningIcon size={16} className="mr-1 inline" />
          {t(errorKey(error))}
        </p>
      ) : null}
    </li>
  );
}

function PickedOrder({ order }: { order: IncidentSummary }) {
  return (
    <li>
      <Link
        to={`/incidents/${order.incidentId}`}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-mist/40"
      >
        <TypeSign type={order.type} size="sm" />
        <div className="min-w-0 flex-1">
          <OrderDetails order={order} />
          <div className="mt-1.5">
            <IncidentStateBadge state={order.state} />
          </div>
        </div>
        <ChevronIcon size={20} className="text-haze" />
      </Link>
    </li>
  );
}

export function OrdersPage() {
  const { t } = useTranslation();
  const me = useMe();
  const { partner, query, current, picked } = useOrders();

  if (me.isPending) {
    return (
      <Screen tabs back="/" title={t('orders.title')}>
        <ListSkeleton />
      </Screen>
    );
  }
  if (!partner) return <Navigate to="/" replace />;

  return (
    <Screen tabs back="/" title={t('orders.title')}>
      <DutyCard />
      {query.isPending ? (
        <ListSkeleton />
      ) : query.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(query.error))}
        </Notice>
      ) : (
        <div className="space-y-9">
          <section>
            <h2 className="sign text-xl">{t('orders.current')}</h2>
            {current.length === 0 ? (
              <p className="mt-2 text-haze">{t('orders.noCurrent')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
                {current.map((order) => (
                  <CurrentOrder key={order.incidentId} order={order} />
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="sign text-xl">{t('orders.picked')}</h2>
            {picked.length === 0 ? (
              <p className="mt-2 text-haze">{t('orders.noPicked')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
                {picked.map((order) => (
                  <PickedOrder key={order.incidentId} order={order} />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Screen>
  );
}
