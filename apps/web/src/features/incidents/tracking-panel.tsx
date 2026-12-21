// Live delivery tracking (21 Dec, at the humans' request, Swiggy-style). Once a delivery partner
// picks up an order, the reporter sees them move on a map, when it was picked up and how long it
// will take; below that, who ordered and what, then the delivery partner. Both sides call each
// other through one masked number (Exotel): neither sees the other's real phone.
// The partner gets "Get directions", which opens Google Maps at the reporter's spot; that read is
// access-logged like every exact-location read (TRU-5).
import type { DeliveryContact, ExactLocation, IncidentDetail } from '@frostlink/shared';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { ClockIcon, PhoneIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { api, errorKey } from '../../lib/api.ts';
import { useDeliveryContact, useLiveTracking, useMaskedCall } from '../../lib/incident-queries.ts';
import { formatTime } from '../../lib/time.ts';

const TrackingMap = lazy(() => import('../../components/tracking-map.tsx'));

const LIVE_STATES = new Set(['ASSIGNED', 'IN_PROGRESS']);

/** Shown to the reporter and the partner while a delivery is under way. */
export function shouldTrack(incident: IncidentDetail, isAreaManager: boolean): boolean {
  if (incident.type !== 'HELP' || !LIVE_STATES.has(incident.state)) return false;
  const holding = incident.places.some(
    (place) => place.isMe && (place.state === 'ASSIGNED' || place.state === 'IN_PROGRESS'),
  );
  return incident.isReporter || holding || isAreaManager;
}

function CallButton({ incidentId, label }: { incidentId: string; label: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const call = useMaskedCall(incidentId);
  return (
    <div>
      <Button
        disabled={call.isPending}
        onClick={() => {
          call.mutate(undefined, {
            onSuccess: () => {
              toast(t('tracking.calling'));
            },
          });
        }}
      >
        <PhoneIcon size={18} />
        {label}
      </Button>
      {call.error ? <p className="mt-2 text-sm text-ember">{t(errorKey(call.error))}</p> : null}
    </div>
  );
}

function Person({
  title,
  name,
  contact,
  incidentId,
  callLabel,
}: {
  title: string;
  name: string;
  contact: DeliveryContact;
  incidentId: string;
  callLabel: string | null;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 border-t-2 border-mist/70 pt-4">
      <h3 className="text-sm font-semibold text-haze">{title}</h3>
      <p className="sign text-lg">{name}</p>
      <p>
        <span className="text-haze">{t('tracking.phone')} </span>
        {contact.callNumber ?? t('tracking.noCallNumber')}
      </p>
      {callLabel && contact.canCall ? (
        <CallButton incidentId={incidentId} label={callLabel} />
      ) : null}
    </div>
  );
}

function Directions({ incidentId }: { incidentId: string }) {
  const { t } = useTranslation();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <Button
        variant="lit"
        wide
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          // Open the tab first, inside the tap, so the browser doesn't block it.
          const tab = window.open('', '_blank');
          api
            .get<ExactLocation>(`/incidents/${encodeURIComponent(incidentId)}/location`)
            .then((location) => {
              if (!location.point) throw new Error('no point');
              const url = `https://www.google.com/maps/dir/?api=1&destination=${String(location.point.lat)},${String(location.point.lng)}&travelmode=driving`;
              if (tab) tab.location.href = url;
              else window.location.href = url;
            })
            .catch((failure: unknown) => {
              tab?.close();
              setError(failure);
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {t('tracking.directions')}
      </Button>
      <p className="mt-2 text-sm text-haze">{t('tracking.directionsHint')}</p>
      {error ? <p className="mt-2 text-sm text-ember">{t(errorKey(error))}</p> : null}
    </div>
  );
}

export function TrackingPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const tracking = useLiveTracking(incident.incidentId, true);
  const contact = useDeliveryContact(incident.incidentId, true);
  const isPartner = incident.places.some((place) => place.isMe);
  const live = tracking.data;
  const arrival =
    live?.etaMinutes != null
      ? formatTime(new Date(Date.now() + live.etaMinutes * 60_000).toISOString())
      : null;

  return (
    <section className="mt-6 space-y-4 rounded-group bg-fog p-4">
      <h2 className="sign text-xl">
        {isPartner ? t('tracking.partnerTitle') : t('tracking.title')}
      </h2>

      {tracking.isPending ? (
        <Loading />
      ) : live ? (
        <>
          {!isPartner || live.partner.point ? (
            <Suspense fallback={<div className="h-72 rounded-group bg-night" />}>
              <TrackingMap partner={live.partner.point} destination={live.destination} />
            </Suspense>
          ) : null}
          {live.partner.point ? null : (
            <p className="text-sm text-haze">{t('tracking.waitingForPosition')}</p>
          )}
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-field bg-night p-3">
              <dt className="text-sm text-haze">{t('tracking.picked')}</dt>
              <dd className="sign text-lg">{formatTime(live.pickedAt)}</dd>
            </div>
            <div className="rounded-field bg-night p-3">
              <dt className="flex items-center gap-1 text-sm text-haze">
                <ClockIcon size={14} />
                {t('tracking.eta')}
              </dt>
              <dd className="sign text-lg">
                {live.etaMinutes != null
                  ? t('tracking.etaMinutes', { count: live.etaMinutes })
                  : t('tracking.etaUnknown')}
              </dd>
              {arrival ? (
                <dd className="text-sm text-haze">{t('tracking.arrivesAt', { time: arrival })}</dd>
              ) : null}
            </div>
          </dl>
        </>
      ) : (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(tracking.error))}
        </Notice>
      )}

      {isPartner ? <Directions incidentId={incident.incidentId} /> : null}

      {contact.data ? (
        <>
          <Person
            title={t('tracking.reporter')}
            name={contact.data.reporter.displayName}
            contact={contact.data}
            incidentId={incident.incidentId}
            callLabel={isPartner ? t('tracking.callReporter') : null}
          />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-haze">{t('tracking.order')}</h3>
            <p className="sign">{t(`category.${contact.data.order.category}`)}</p>
            {contact.data.order.quantity != null ? (
              <p>{t('tracking.quantity', { count: contact.data.order.quantity })}</p>
            ) : null}
            {contact.data.order.people != null ? (
              <p>{t('tracking.people', { count: contact.data.order.people })}</p>
            ) : null}
          </div>
          {contact.data.partner ? (
            <Person
              title={t('tracking.partner')}
              name={contact.data.partner.displayName}
              contact={contact.data}
              incidentId={incident.incidentId}
              callLabel={incident.isReporter ? t('tracking.callPartner') : null}
            />
          ) : null}
          {contact.data.callNumber ? (
            <p className="text-sm text-haze">{t('tracking.maskedHint')}</p>
          ) : null}
        </>
      ) : contact.isPending ? null : (
        <p className="text-sm text-ember">{t(errorKey(contact.error))}</p>
      )}
    </section>
  );
}
