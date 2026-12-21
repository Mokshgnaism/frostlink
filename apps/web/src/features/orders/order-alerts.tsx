// New-order pop-ups for delivery partners (21 Dec). When a new current order arrives, a box
// shows for 45 seconds with a visible countdown, then goes. The cross closes it at once. Each
// order pops up once (remembered on this device). The alerts live outside React state, so they
// stay put while the person moves between screens.
import type { IncidentSummary } from '@frostlink/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CrossIcon } from '../../components/ui/icons.tsx';
import { useOrders } from '../../lib/orders.ts';

export const ORDER_ALERT_SECONDS = 45;
const MAX_SHOWN = 3;
const SEEN_KEY = 'fl-orders-notified';

interface Alert {
  order: IncidentSummary;
  until: number;
}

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

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}
function writeSeen(seen: Set<string>) {
  // Keep the newest 200 so the list never grows without end.
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-200)));
}

function dismiss(incidentId: string) {
  setAlerts(alerts.filter((alert) => alert.order.incidentId !== incidentId));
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

export function OrderAlerts() {
  const { t } = useTranslation();
  const { partner, current } = useOrders();
  const shown = useSyncExternalStore(subscribe, () => alerts);
  const now = useNow(shown.length > 0);

  // New current orders become alerts, once each.
  const currentIds = current.map((order) => order.incidentId).join(',');
  useEffect(() => {
    if (!partner || current.length === 0) return;
    const seen = readSeen();
    const fresh = current.filter((order) => !seen.has(order.incidentId));
    if (fresh.length === 0) return;
    fresh.forEach((order) => seen.add(order.incidentId));
    writeSeen(seen);
    const until = Date.now() + ORDER_ALERT_SECONDS * 1000;
    setAlerts([...fresh.map((order) => ({ order, until })), ...alerts].slice(0, MAX_SHOWN));
  }, [partner, currentIds]);

  // Time's up, or the order was picked up or taken: the box goes.
  useEffect(() => {
    const open = new Set(current.map((order) => order.incidentId));
    const kept = alerts.filter((alert) => alert.until > now && open.has(alert.order.incidentId));
    if (kept.length !== alerts.length) setAlerts(kept);
  }, [now, currentIds]);

  if (!partner || shown.length === 0) return null;
  return (
    <div
      className="fixed right-4 bottom-24 z-40 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 md:bottom-6"
      aria-live="polite"
    >
      {shown.map(({ order, until }) => {
        const seconds = Math.max(0, Math.ceil((until - now) / 1000));
        return (
          <div
            key={order.incidentId}
            role="status"
            className="glass rounded-group border border-lamp/60 bg-night p-4 shadow-lg"
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t('orders.alertTitle')}</p>
                <p className="text-sm text-haze">
                  {t(`category.${order.category}`)}
                  {order.roughDistanceM != null
                    ? `, ${t('orders.alertDistance', { km: (order.roughDistanceM / 1000).toFixed(1) })}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismiss(order.incidentId);
                }}
                className="grid size-9 shrink-0 place-items-center rounded-field text-haze hover:bg-fog hover:text-frost"
                aria-label={t('orders.alertClose')}
              >
                <CrossIcon size={18} />
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <Link
                to="/orders"
                onClick={() => {
                  dismiss(order.incidentId);
                }}
                className="text-sm font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
              >
                {t('orders.alertView')}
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
