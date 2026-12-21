// Shares the delivery partner's position while they hold an order (21 Dec, at the humans'
// request): from pick-up until delivery, every ~15 seconds, so the reporter can watch them come.
// Only while the app is open, only for the order they hold, and the server keeps just the latest
// spot, rounded to about 11 m. A small notice says it is happening.
import type { LatLng } from '@frostlink/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { api } from '../../lib/api.ts';
import { useMe } from '../../lib/queries.ts';

const SEND_EVERY_MS = 15_000;

export function LiveTracker() {
  const { t } = useTranslation();
  const me = useMe();
  const incidentId = me.data?.volunteer?.activeIncidentId ?? null;
  const latest = useRef<{ point: LatLng; accuracyM: number } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    if (!incidentId || !('geolocation' in navigator)) return;
    setStopped(false);
    const path = `/incidents/${encodeURIComponent(incidentId)}/tracking`;
    const send = () => {
      const fix = latest.current;
      if (!fix || document.hidden) return;
      api.put(path, { point: fix.point, accuracyM: fix.accuracyM }).then(
        () => {
          setSharing(true);
        },
        // Not picked up yet, or already delivered: nothing to share until it changes.
        () => {
          setSharing(false);
        },
      );
    };
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const first = latest.current === null;
        latest.current = {
          point: { lat: position.coords.latitude, lng: position.coords.longitude },
          accuracyM: Math.min(10_000, Math.round(position.coords.accuracy)),
        };
        if (first) send();
      },
      () => {
        setStopped(true);
        setSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    const timer = window.setInterval(send, SEND_EVERY_MS);
    return () => {
      navigator.geolocation.clearWatch(watch);
      window.clearInterval(timer);
      latest.current = null;
      setSharing(false);
    };
  }, [incidentId]);

  if (!incidentId || (!sharing && !stopped)) return null;
  return (
    <Link
      to={`/incidents/${incidentId}`}
      role="status"
      className="fixed inset-x-0 top-2 z-40 mx-auto flex w-fit max-w-[92vw] items-center gap-2 rounded-full border-2 border-mist bg-fog px-4 py-1.5 text-sm font-semibold shadow-lg"
    >
      <span
        aria-hidden="true"
        className={`size-2.5 rounded-full ${stopped ? 'bg-ember' : 'animate-pulse bg-ice'}`}
      />
      {stopped ? t('tracking.sharingBlocked') : t('tracking.sharing')}
    </Link>
  );
}
