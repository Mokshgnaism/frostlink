// One incident, for everyone linked to it (STA-1, STA-2, DEL-1…DEL-4, TRU-5, TRU-6, MAN-2).
// The buttons come only from `actions`, which the server works out from the stored state and the
// caller; this page never re-decides the rules (docs/api/p3-reports-incidents.md §2).
import {
  ETA_MINUTES_MAX,
  PLACES_MAX,
  PLACES_MIN,
  type IncidentDetail,
  type IncidentState,
  type ManagerDecisionAction,
  type PlaceView,
} from '@frostlink/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { TypeSign } from '../../components/report-plate.tsx';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { ChoiceGroup, ConfirmBox, TextField } from '../../components/ui/fields.tsx';
import { CheckIcon, ShieldIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge, type Tone } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import {
  useAccept,
  useDecline,
  useCancel,
  useCheckIn,
  useConfirm,
  useExactLocation,
  useFinish,
  useIncident,
  useManagerDecision,
  useRelease,
  useStart,
} from '../../lib/incident-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { formatTime } from '../../lib/time.ts';
import { FundingPanel } from './funding-panel.tsx';
import { ProofPanel } from './proof-panel.tsx';
import { StarRating } from './star-rating.tsx';
import { shouldTrack, TrackingPanel } from './tracking-panel.tsx';

const STATE_TONES: Record<IncidentState, Tone> = {
  OPEN: 'waiting',
  ASSIGNED: 'ok',
  IN_PROGRESS: 'ok',
  AWAITING_CONFIRMATION: 'waiting',
  ESCALATED: 'danger',
  RESOLVED: 'ok',
  UNMET: 'stopped',
  CANCELLED: 'stopped',
};

export function IncidentStateBadge({ state }: { state: IncidentState }) {
  const { t } = useTranslation();
  return <StatusBadge tone={STATE_TONES[state]}>{t(`incidentState.${state}`)}</StatusBadge>;
}

function ActionError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-ember">
      {t(errorKey(error))}
    </p>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 space-y-4 rounded-group bg-fog p-4">
      <h2 className="sign text-xl">{title}</h2>
      {children}
    </section>
  );
}

function AcceptPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const accept = useAccept(incident.incidentId);
  const decline = useDecline(incident.incidentId);
  const isHazard = incident.type !== 'HELP';
  const [safety, setSafety] = useState(false);
  return (
    <Panel title={t('incident.offerTitle')}>
      {incident.roughDistanceM === undefined ? null : (
        <p className="text-haze">
          {incident.roughDistanceM === null
            ? t('incident.distanceUnknown')
            : t('incident.distance', { km: (incident.roughDistanceM / 1000).toFixed(1) })}
        </p>
      )}
      {isHazard ? (
        <ConfirmBox label={t('incident.safetyConfirm')} checked={safety} onChange={setSafety} />
      ) : null}
      <Button
        variant="lit"
        wide
        disabled={accept.isPending || (isHazard && !safety)}
        onClick={() => {
          accept.mutate(isHazard ? { safetyConfirmed: true } : {}, {
            onSuccess: () => {
              toast(t('incident.accepted'));
            },
          });
        }}
      >
        {t('incident.accept')}
      </Button>
      <Button
        wide
        className="mt-2"
        disabled={decline.isPending}
        onClick={() => {
          decline.mutate(undefined, {
            onSuccess: () => {
              toast(t('orders.rejected'));
            },
          });
        }}
      >
        {t('orders.reject')}
      </Button>
      <ActionError error={accept.error ?? decline.error} />
    </Panel>
  );
}

function StartPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const start = useStart(incident.incidentId);
  const [eta, setEta] = useState('15');
  const minutes = Number(eta);
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= ETA_MINUTES_MAX;
  return (
    <Panel title={t('incident.startTitle')}>
      <p className="text-haze">{t('incident.startHint')}</p>
      <TextField
        label={t('incident.etaMinutes')}
        type="number"
        inputMode="numeric"
        min={1}
        max={ETA_MINUTES_MAX}
        value={eta}
        onChange={(event) => {
          setEta(event.target.value);
        }}
        error={valid || eta === '' ? undefined : t('incident.etaInvalid', { max: ETA_MINUTES_MAX })}
      />
      <Button
        variant="lit"
        wide
        disabled={!valid || start.isPending}
        onClick={() => {
          start.mutate({ etaMinutes: minutes });
        }}
      >
        {t('incident.start')}
      </Button>
      <ActionError error={start.error} />
    </Panel>
  );
}

function CheckInPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const checkIn = useCheckIn(incident.incidentId);
  const [eta, setEta] = useState('10');
  const minutes = Number(eta);
  const valid = Number.isInteger(minutes) && minutes >= 1 && minutes <= ETA_MINUTES_MAX;
  return (
    <Panel title={t('incident.checkInTitle')}>
      <Button
        variant="lit"
        wide
        disabled={checkIn.isPending}
        onClick={() => {
          checkIn.mutate({ arrived: true });
        }}
      >
        <CheckIcon size={18} />
        {t('incident.arrived')}
      </Button>
      <div className="flex items-end gap-3">
        <div className="w-32">
          <TextField
            label={t('incident.stillComing')}
            type="number"
            inputMode="numeric"
            min={1}
            max={ETA_MINUTES_MAX}
            value={eta}
            onChange={(event) => {
              setEta(event.target.value);
            }}
          />
        </div>
        <Button
          disabled={!valid || checkIn.isPending}
          onClick={() => {
            checkIn.mutate({ etaMinutes: minutes });
          }}
        >
          {t('incident.updateEta')}
        </Button>
      </div>
      <ActionError error={checkIn.error} />
    </Panel>
  );
}

function FinishPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const finish = useFinish(incident.incidentId);
  const [quantity, setQuantity] = useState(String(incident.report.quantity ?? 1));
  const [hazardState, setHazardState] = useState<'CLEARED' | 'STILL_THERE' | 'WORSE'>();
  const delivered = Number(quantity);
  const isHelp = incident.type === 'HELP';
  const ready = isHelp ? Number.isInteger(delivered) && delivered >= 0 : hazardState !== undefined;
  return (
    <Panel title={t('incident.finishTitle')}>
      {isHelp ? (
        <TextField
          label={t('incident.quantityDelivered')}
          type="number"
          inputMode="numeric"
          min={0}
          value={quantity}
          onChange={(event) => {
            setQuantity(event.target.value);
          }}
        />
      ) : (
        <ChoiceGroup
          label={t('incident.hazardState')}
          columns={3}
          options={(['CLEARED', 'STILL_THERE', 'WORSE'] as const).map((value) => ({
            value,
            label: t(`hazardState.${value}`),
          }))}
          value={hazardState}
          onChange={setHazardState}
        />
      )}
      <Button
        variant="lit"
        wide
        disabled={!ready || finish.isPending}
        onClick={() => {
          if (isHelp) finish.mutate({ kind: 'DELIVERY', quantityDelivered: delivered });
          else if (hazardState) finish.mutate({ kind: 'HAZARD', hazardState });
        }}
      >
        {t('incident.finish')}
      </Button>
      <ActionError error={finish.error} />
    </Panel>
  );
}

function ConfirmPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const confirm = useConfirm(incident.incidentId);
  const [rating, setRating] = useState<number | null>(null);
  const outcome = incident.outcome;
  return (
    <Panel title={t(incident.type === 'HELP' ? 'incident.confirmTitle' : 'incident.verifyTitle')}>
      {outcome?.quantityDelivered != null ? (
        <p>{t('incident.deliveredCount', { count: outcome.quantityDelivered })}</p>
      ) : null}
      {outcome?.hazardState ? <p>{t(`hazardState.${outcome.hazardState}`)}</p> : null}
      {incident.type === 'HELP' && incident.places.length > 0 ? (
        <StarRating value={rating} onChange={setRating} />
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="lit"
          disabled={confirm.isPending}
          onClick={() => {
            confirm.mutate(
              { received: true, ...(rating !== null ? { rating } : {}) },
              {
                onSuccess: () => {
                  toast(t('incident.confirmed'));
                },
              },
            );
          }}
        >
          <CheckIcon size={18} />
          {t(incident.type === 'HELP' ? 'incident.received' : 'incident.outcomeRight')}
        </Button>
        <Button
          disabled={confirm.isPending}
          onClick={() => {
            confirm.mutate({ received: false });
          }}
        >
          {t(incident.type === 'HELP' ? 'incident.notReceived' : 'incident.outcomeWrong')}
        </Button>
      </div>
      <ActionError error={confirm.error} />
    </Panel>
  );
}

function LocationPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  const location = useExactLocation(incident.incidentId, asked);
  const point = location.data?.point;
  return (
    <Panel title={t('incident.locationTitle')}>
      <p className="text-sm text-haze">{t('incident.locationLogged')}</p>
      {!asked ? (
        <Button
          onClick={() => {
            setAsked(true);
          }}
        >
          {t('incident.showLocation')}
        </Button>
      ) : location.isPending ? (
        <Loading />
      ) : location.data ? (
        <dl className="space-y-2">
          {point ? (
            <div>
              <dt className="text-sm text-haze">{t('incident.point')}</dt>
              <dd className="sign">
                {point.lat.toFixed(5)}, {point.lng.toFixed(5)}
                {location.data.accuracyM == null
                  ? ''
                  : ` ±${String(Math.round(location.data.accuracyM))} m`}
              </dd>
              <a
                className="font-semibold underline decoration-mist decoration-2 underline-offset-4"
                href={`geo:${String(point.lat)},${String(point.lng)}`}
              >
                {t('incident.openInMaps')}
              </a>
            </div>
          ) : null}
          <div>
            <dt className="text-sm text-haze">{t('incident.landmark')}</dt>
            <dd>{location.data.landmark}</dd>
          </div>
          {location.data.meetingPoint ? (
            <div>
              <dt className="text-sm text-haze">{t('incident.meetingPoint')}</dt>
              <dd>{location.data.meetingPoint}</dd>
            </div>
          ) : null}
          {location.data.reporterStaying != null ? (
            <p className="text-haze">
              {t(location.data.reporterStaying ? 'incident.staying' : 'incident.notStaying')}
            </p>
          ) : null}
        </dl>
      ) : (
        <ActionError error={location.error} />
      )}
    </Panel>
  );
}

/** Secondary actions that end someone's part: asked twice, never lit. */
function EndingAction({
  label,
  question,
  pending,
  error,
  onConfirm,
}: {
  label: string;
  question: string;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <div className="mt-4">
      {asking ? (
        <div className="rounded-group bg-fog p-4">
          <p>{question}</p>
          <div className="mt-3 flex gap-3">
            <Button variant="danger" disabled={pending} onClick={onConfirm}>
              {label}
            </Button>
            <TextButton
              onClick={() => {
                setAsking(false);
              }}
            >
              {t('app.cancel')}
            </TextButton>
          </div>
        </div>
      ) : (
        <TextButton
          onClick={() => {
            setAsking(true);
          }}
        >
          {label}
        </TextButton>
      )}
      <ActionError error={error} />
    </div>
  );
}

function Places({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const held = incident.places.filter(
    (place) => place.state === 'ASSIGNED' || place.state === 'IN_PROGRESS',
  );
  const placeTone = (place: PlaceView): Tone =>
    place.state === 'IN_PROGRESS' || place.state === 'FINISHED' ? 'ok' : 'waiting';
  return (
    <section className="mt-8">
      <h2 className="sign text-xl">
        {t('incident.places', { taken: incident.placesTaken, total: incident.placesTotal })}
      </h2>
      {held.length === 0 ? (
        <p className="mt-2 text-haze">{t('incident.nobodyYet')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
          {held.map((place, index) => (
            <li key={`${place.displayName}-${String(index)}`} className="flex gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {place.isMe ? t('incident.you') : place.displayName}
                </p>
                {place.isLead ? <p className="text-sm text-haze">{t('incident.lead')}</p> : null}
                {place.approvedByGroup ? (
                  <p className="text-sm text-haze">
                    {t('incident.approvedBy', { group: place.approvedByGroup })}
                  </p>
                ) : null}
                {place.eta ? (
                  <p className="text-sm text-haze">
                    {t('incident.eta', { time: formatTime(place.eta) })}
                  </p>
                ) : null}
              </div>
              <StatusBadge tone={placeTone(place)}>{t(`placeState.${place.state}`)}</StatusBadge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Timeline({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  return (
    <section className="mt-8">
      <h2 className="sign text-xl">{t('incident.timeline')}</h2>
      <ol className="mt-3 space-y-3 border-l-2 border-mist pl-4">
        {[...incident.timeline].reverse().map((entry) => (
          <li key={entry.eventId}>
            <p>{t(`incidentEvent.${entry.type}`)}</p>
            <p className="text-sm text-haze">
              {formatTime(entry.at)}
              {entry.reason === 'NOT_STARTED_IN_TIME' ||
              entry.reason === 'NO_CHECK_IN_REPLY' ||
              entry.reason === 'NOBODY_ACCEPTED' ||
              entry.reason === 'NEED_BY_PASSED' ||
              entry.reason === 'OUTSIDE_AREAS' ||
              entry.reason === 'NO_ANSWER_IN_12H'
                ? `: ${t(`incidentReason.${entry.reason}`)}`
                : ''}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ManagerTools({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const decide = useManagerDecision(incident.incidentId);
  const [action, setAction] = useState<ManagerDecisionAction>();
  const [reason, setReason] = useState('');
  const [places, setPlaces] = useState(String(incident.placesTotal));
  const final = ['RESOLVED', 'UNMET', 'CANCELLED'].includes(incident.state);
  const options: ManagerDecisionAction[] = [
    ...(incident.state === 'ESCALATED' ? (['REOPEN', 'CLOSE'] as const) : []),
    ...(final ? [] : (['SET_PLACES'] as const)),
    ...(incident.sensitive && (incident.state === 'ASSIGNED' || incident.state === 'IN_PROGRESS')
      ? (['RELEASE_LOCATION'] as const)
      : []),
  ];
  if (options.length === 0) return null;
  const count = Number(places);
  const reasonOk = reason.trim().length >= 3;
  const placesOk = Number.isInteger(count) && count >= PLACES_MIN && count <= PLACES_MAX;
  const ready = action !== undefined && reasonOk && (action !== 'SET_PLACES' || placesOk);

  return (
    <section className="mt-9 border-t border-mist/70 pt-6">
      <h2 className="sign flex items-center gap-2 text-xl">
        <ShieldIcon />
        {t('incident.managerTitle')}
      </h2>
      <div className="mt-4 space-y-4">
        <ChoiceGroup
          label={t('incident.decision')}
          columns={2}
          options={options.map((value) => ({ value, label: t(`decision.${value}`) }))}
          value={action}
          onChange={setAction}
        />
        {action === 'SET_PLACES' ? (
          <TextField
            label={t('incident.placesCount')}
            type="number"
            inputMode="numeric"
            min={PLACES_MIN}
            max={PLACES_MAX}
            value={places}
            onChange={(event) => {
              setPlaces(event.target.value);
            }}
          />
        ) : null}
        <TextField
          label={t('incident.reason')}
          hint={t('incident.reasonHint')}
          maxLength={500}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
        <Button
          disabled={!ready || decide.isPending}
          onClick={() => {
            if (!action) return;
            const request =
              action === 'SET_PLACES'
                ? { action, places: count, reason: reason.trim() }
                : { action, reason: reason.trim() };
            decide.mutate(request, {
              onSuccess: () => {
                setReason('');
                setAction(undefined);
                toast(t('incident.decided'));
              },
            });
          }}
        >
          {t('incident.decide')}
        </Button>
        <ActionError error={decide.error} />
      </div>
    </section>
  );
}

export function IncidentPage() {
  const { t } = useTranslation();
  const { incidentId = '' } = useParams();
  const query = useIncident(incidentId);
  const me = useMe();
  const release = useRelease(incidentId);
  const cancel = useCancel(incidentId);
  const incident = query.data;

  if (query.isPending) {
    return (
      <Screen back="/incidents">
        <Loading />
      </Screen>
    );
  }
  if (!incident) {
    return (
      <Screen back="/incidents" title={t('incident.missing')}>
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(query.error))}
        </Notice>
      </Screen>
    );
  }

  const can = (action: string) => incident.actions.some((candidate) => candidate === action);
  const isAreaManager =
    me.data?.role === 'ADMIN' ||
    (me.data?.role === 'MANAGER' && me.data.managerOf.includes(incident.areaId));

  return (
    <Screen back="/incidents">
      <div className="flex items-start gap-3.5">
        <TypeSign type={incident.type} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-haze">{t(`reportType.${incident.type}`)}</p>
          <h1 className="sign text-2xl leading-tight">{t(`category.${incident.category}`)}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            <IncidentStateBadge state={incident.state} />
            {incident.sensitive ? (
              <StatusBadge tone="trusted">{t('incident.sensitive')}</StatusBadge>
            ) : null}
            {incident.unconfirmed ? (
              <StatusBadge tone="waiting">{t('incident.unconfirmed')}</StatusBadge>
            ) : null}
          </div>
        </div>
      </div>

      <p className="mt-5">{t(`incidentStateHint.${incident.state}`)}</p>
      {incident.needBy ? (
        <p className="mt-1 text-sm text-haze">
          {t('incident.needBy', { time: formatTime(incident.needBy) })}
        </p>
      ) : null}
      {incident.report.description ? (
        <p className="mt-3 whitespace-pre-line text-haze">{incident.report.description}</p>
      ) : null}

      {shouldTrack(incident, isAreaManager) ? <TrackingPanel incident={incident} /> : null}
      {can('ACCEPT') ? <AcceptPanel incident={incident} /> : null}
      {can('START') ? <StartPanel incident={incident} /> : null}
      {can('CHECK_IN') ? <CheckInPanel incident={incident} /> : null}
      {can('FINISH') ? <FinishPanel incident={incident} /> : null}
      <FundingPanel incident={incident} />
      <ProofPanel incident={incident} />
      {can('CONFIRM') ? <ConfirmPanel incident={incident} /> : null}
      {can('VIEW_LOCATION') ? <LocationPanel incident={incident} /> : null}

      <Places incident={incident} />
      <Timeline incident={incident} />

      {can('RELEASE') ? (
        <EndingAction
          label={t('incident.release')}
          question={t('incident.releaseQuestion')}
          pending={release.isPending}
          error={release.error}
          onConfirm={() => {
            release.mutate(undefined);
          }}
        />
      ) : null}
      {can('CANCEL') ? (
        <EndingAction
          label={t('incident.cancel')}
          question={t('incident.cancelQuestion')}
          pending={cancel.isPending}
          error={cancel.error}
          onConfirm={() => {
            cancel.mutate(undefined);
          }}
        />
      ) : null}

      {isAreaManager ? <ManagerTools incident={incident} /> : null}
    </Screen>
  );
}
