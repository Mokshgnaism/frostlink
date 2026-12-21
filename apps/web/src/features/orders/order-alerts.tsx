// In-app updates (21 Dec). One stack of pop-ups, each shown for 45 seconds with a visible
// countdown and a cross to close it at once:
// - delivery partners: a new order nearby;
// - reporters: a volunteer picked up their request, delivered it, or it was completed;
// - managers: a volunteer rejected a request, or a request needs a manager.
// The app checks every 10 seconds (the incident lists' refresh). Each update pops up once,
// remembered on this device. Alerts live outside React state, so they survive changing screens.
import type { IncidentState } from '@frostlink/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CrossIcon } from '../../components/ui/icons.tsx';
import { useIncidents } from '../../lib/incident-queries.ts';
import { useOrders } from '../../lib/orders.ts';
import { useMe } from '../../lib/queries.ts';

export const ORDER_ALERT_SECONDS = 45;
const MAX_SHOWN = 3;

interface Alert {
  id: string;
  title: string;
  body: string;
  to: string;
  link: string;
  until: number;
  /** An order alert goes as soon as the order is no longer open. */
  orderId?: string;
}

// ------------------------------------------------------------------ the store

let alerts: Alert[] = [];
const listeners = new Set<() => void>();
function setAlerts(next: Alert[]) {
  alerts = next;
  listeners.forEach((listener) => {
    listener();
  });
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function push(fresh: Omit<Alert, 'until'>[]) {
  if (fresh.length === 0) return;
  const until = Date.now() + ORDER_ALERT_SECONDS * 1000;
  const ids = new Set(fresh.map((alert) => alert.id));
  setAlerts(
    [
      ...fresh.map((alert) => ({ ...alert, until })),
      ...alerts.filter((alert) => !ids.has(alert.id)),
    ].slice(0, MAX_SHOWN),
  );
}
function dismiss(id: string) {
  setAlerts(alerts.filter((alert) => alert.id !== id));
}

/** What this device has already shown, per key (kept small). */
function readMemory(key: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}
function writeMemory(key: string, memory: Record<string, string>) {
  const entries = Object.entries(memory).slice(-200);
  localStorage.setItem(key, JSON.stringify(Object.fromEntries(entries)));
}

// ------------------------------------------------------------------ watchers

/** Delivery partners: each new current order, once. */
function useOrderWatcher() {
  const { t } = useTranslation();
  const { partner, current } = useOrders();
  const ids = current.map((order) => order.incidentId).join(',');
  useEffect(() => {
    if (!partner) return;
    const seen = readMemory('fl-orders-notified-v2');
    const fresh = current.filter((order) => !seen[order.incidentId]);
    fresh.forEach((order) => (seen[order.incidentId] = '1'));
    writeMemory('fl-orders-notified-v2', seen);
    push(
      fresh.map((order) => ({
        id: `order-${order.incidentId}`,
        orderId: order.incidentId,
        title: t('orders.alertTitle'),
        body:
          t(`category.${order.category}`) +
          (order.roughDistanceM != null
            ? `, ${t('orders.alertDistance', { km: (order.roughDistanceM / 1000).toFixed(1) })}`
            : ''),
        to: '/orders',
        link: t('orders.alertView'),
      })),
    );
    // Picked up, rejected or taken by someone else: its alert goes.
    const open = new Set(current.map((order) => order.incidentId));
    const kept = alerts.filter((alert) => !alert.orderId || open.has(alert.orderId));
    if (kept.length !== alerts.length) setAlerts(kept);
  }, [partner, ids]);
}

/** Which reporter update a state change means, if any. */
function reporterUpdate(before: IncidentState, now: IncidentState): string | null {
  if (before === now) return null;
  if (now === 'ASSIGNED' || now === 'IN_PROGRESS') {
    return before === 'ASSIGNED' && now === 'IN_PROGRESS' ? 'onTheWay' : 'assigned';
  }
  if (now === 'AWAITING_CONFIRMATION') return 'delivered';
  if (now === 'RESOLVED') return 'completed';
  return null;
}

/** Reporters: their request was picked up, is on the way, delivered or completed. */
function useReporterWatcher(signedIn: boolean) {
  const { t } = useTranslation();
  const mine = useIncidents('MINE', signedIn);
  const items = mine.data?.items ?? [];
  const key = items.map((item) => `${item.incidentId}:${item.state}`).join(',');
  useEffect(() => {
    if (!mine.data) return;
    const memory = readMemory('fl-mine-states');
    const fresh: Omit<Alert, 'until'>[] = [];
    for (const item of items) {
      const before = memory[item.incidentId] as IncidentState | undefined;
      memory[item.incidentId] = item.state;
      if (!before) continue; // first sight: remember quietly
      const update = reporterUpdate(before, item.state);
      if (update) {
        fresh.push({
          id: `mine-${item.incidentId}-${item.state}`,
          title: t(`updates.${update}Title`),
          body: t(`updates.${update}Body`, { category: t(`category.${item.category}`) }),
          to: `/incidents/${item.incidentId}`,
          link: t('updates.open'),
        });
      }
    }
    writeMemory('fl-mine-states', memory);
    push(fresh);
  }, [key]);
}

/** Managers: a volunteer rejected a request, or a request needs a manager. */
function useManagerWatcher(isManager: boolean) {
  const { t } = useTranslation();
  const area = useIncidents('AREA', isManager);
  const items = area.data?.items ?? [];
  const key = items
    .map((item) => `${item.incidentId}:${item.state}:${String(item.declinedCount ?? 0)}`)
    .join(',');
  useEffect(() => {
    if (!isManager || !area.data) return;
    const memory = readMemory('fl-area-seen');
    const fresh: Omit<Alert, 'until'>[] = [];
    for (const item of items) {
      const now = `${item.state}:${String(item.declinedCount ?? 0)}`;
      const before = memory[item.incidentId];
      memory[item.incidentId] = now;
      if (!before) continue;
      const [beforeState, beforeDeclined] = before.split(':');
      const category = t(`category.${item.category}`);
      if ((item.declinedCount ?? 0) > Number(beforeDeclined ?? 0)) {
        fresh.push({
          id: `declined-${item.incidentId}-${String(item.declinedCount ?? 0)}`,
          title: t('updates.declinedTitle'),
          body: t('updates.declinedBody', { category }),
          to: `/incidents/${item.incidentId}`,
          link: t('updates.open'),
        });
      }
      if (item.state === 'ESCALATED' && beforeState !== 'ESCALATED') {
        fresh.push({
          id: `escalated-${item.incidentId}`,
          title: t('updates.escalatedTitle'),
          body: t('updates.escalatedBody', { category }),
          to: '/manage/queue',
          link: t('updates.openQueue'),
        });
      }
    }
    writeMemory('fl-area-seen', memory);
    push(fresh);
  }, [isManager, key]);
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [active]);
  return now;
}

// ------------------------------------------------------------------ the stack

export function OrderAlerts() {
  const { t } = useTranslation();
  const me = useMe();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  useOrderWatcher();
  useReporterWatcher(!!me.data);
  useManagerWatcher(isManager);
  const shown = useSyncExternalStore(subscribe, () => alerts);
  const now = useNow(shown.length > 0);

  // Time's up: the box goes.
  useEffect(() => {
    const kept = alerts.filter((alert) => alert.until > now);
    if (kept.length !== alerts.length) setAlerts(kept);
  }, [now]);

  if (shown.length === 0) return null;
  return (
    <div
      className="fixed right-4 bottom-24 z-40 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-6"
      aria-live="polite"
    >
      {shown.map((alert) => {
        const seconds = Math.max(0, Math.ceil((alert.until - now) / 1000));
        return (
          <div
            key={alert.id}
            role="status"
            className="glass rounded-group border border-lamp/60 bg-night p-4 shadow-lg"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{alert.title}</p>
                <p className="text-sm text-haze">{alert.body}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismiss(alert.id);
                }}
                className="grid size-9 shrink-0 place-items-center rounded-field text-haze hover:bg-fog hover:text-frost"
                aria-label={t('orders.alertClose')}
              >
                <CrossIcon size={18} />
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Link
                to={alert.to}
                onClick={() => {
                  dismiss(alert.id);
                }}
                className="text-sm font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
              >
                {alert.link}
              </Link>
              <span className="text-sm text-haze tabular-nums">
                {t('orders.alertSeconds', { count: seconds })}
              </span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-mist" aria-hidden="true">
              <div
                className="h-full bg-lamp transition-[width] duration-1000 ease-linear"
                style={{ width: `${String((seconds / ORDER_ALERT_SECONDS) * 100)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
