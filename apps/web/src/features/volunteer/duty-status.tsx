// On duty is a volunteer's "online" switch: offers only go to approved volunteers who are on
// duty nearby (MAT-1). These make it visible everywhere, not only in Me → Settings.
// Going on duty itself stays in the profile, because it reads the location once (SAF-8).
import type { Me } from '@frostlink/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '../../components/ui/button.tsx';
import { CheckIcon, PauseIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useMe, useUpdateMe } from '../../lib/queries.ts';
import { useLocationFix } from '../../lib/use-location-fix.ts';
import { setDrawer } from '../../lib/sidebar.ts';
import { formatTime } from '../../lib/time.ts';

/** The volunteer part of Me, only for approved volunteers who can take requests. */
function activeVolunteer(me: Me | undefined) {
  // Managers and the admin run the other work and never go on duty (21 Dec).
  if (me?.role === 'MANAGER' || me?.role === 'ADMIN') return null;
  const volunteer = me?.volunteer;
  if (!volunteer || volunteer.suspended) return null;
  if (volunteer.status !== 'APPROVED' && volunteer.status !== 'TRUSTED') return null;
  return volunteer;
}

function useDuty() {
  const me = useMe();
  const volunteer = activeVolunteer(me.data);
  if (!volunteer) return null;
  const until = volunteer.duty.until;
  const onDuty = volunteer.duty.onDuty && until !== null && Date.parse(until) > Date.now();
  return { onDuty, until };
}

/** Sidebar row: icon + words, and a tap goes to the duty switch. */
export function DutyPill({ expanded }: { expanded: boolean }) {
  const { t } = useTranslation();
  const duty = useDuty();
  if (!duty) return null;
  const label =
    duty.onDuty && duty.until
      ? t('volunteer.dutyOn', { time: formatTime(duty.until) })
      : t('volunteer.goOnDuty');
  return (
    <Link
      to="/settings#volunteer"
      title={expanded ? undefined : label}
      onClick={() => {
        setDrawer(false);
      }}
      className={`mb-2 flex min-h-12 items-center gap-3 rounded-field border px-3 text-sm font-semibold transition-colors ${
        duty.onDuty
          ? 'border-ice/60 text-frost hover:bg-fog'
          : 'border-mist text-haze hover:bg-fog hover:text-frost'
      } ${expanded ? '' : 'justify-center px-0'}`}
    >
      <span className={`shrink-0 ${duty.onDuty ? 'text-ice' : ''}`}>
        {duty.onDuty ? <CheckIcon size={20} /> : <PauseIcon size={20} />}
      </span>
      {expanded ? <span className="truncate">{label}</span> : null}
    </Link>
  );
}

/**
 * One tap to be available (21 Dec): reads the location once (SAF-8), then goes on duty until
 * switched off. Orders within 30 km of that spot come to the volunteer.
 */
export function DutySwitch() {
  const { t } = useTranslation();
  const toast = useToast();
  const duty = useDuty();
  const update = useUpdateMe();
  const fix = useLocationFix();
  const [wants, setWants] = useState(false);

  useEffect(() => {
    if (!wants || fix.state !== 'FIXED' || !fix.fix) return;
    setWants(false);
    update.mutate(
      { duty: { onDuty: true, base: fix.fix.point } },
      {
        onSuccess: () => {
          toast(t('volunteer.dutyStarted'));
        },
      },
    );
  }, [wants, fix.state, fix.fix, update, toast, t]);

  if (!duty) return null;
  const busy = update.isPending || fix.state === 'LOCATING';
  return (
    <div>
      {duty.onDuty ? (
        <Button
          disabled={busy}
          onClick={() => {
            update.mutate(
              { duty: { onDuty: false } },
              {
                onSuccess: () => {
                  toast(t('volunteer.dutyEnded'));
                },
              },
            );
          }}
        >
          {t('volunteer.goOffDuty')}
        </Button>
      ) : (
        <Button
          variant="lit"
          disabled={busy}
          onClick={() => {
            setWants(true);
            fix.start();
          }}
        >
          {fix.state === 'LOCATING' ? t('location.locating') : t('volunteer.goOnDuty')}
        </Button>
      )}
      {fix.state === 'DENIED' ? (
        <p role="alert" className="mt-2 flex items-center gap-2 text-sm font-semibold text-ember">
          <WarningIcon size={16} />
          {t('location.denied')}
        </p>
      ) : update.error ? (
        <p role="alert" className="mt-2 flex items-center gap-2 text-sm font-semibold text-ember">
          <WarningIcon size={16} />
          {t(errorKey(update.error))}
        </p>
      ) : null}
    </div>
  );
}

/** On Home, for an approved volunteer who is off duty: the reason no orders arrive, and the switch. */
export function DutyBanner() {
  const { t } = useTranslation();
  const duty = useDuty();
  if (!duty || duty.onDuty) return null;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-group border border-mist px-4 py-3.5">
      <PauseIcon className="shrink-0 text-haze" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t('volunteer.offDutyTitle')}</p>
        <p className="text-sm text-haze">{t('volunteer.offDutyBody')}</p>
      </div>
      <DutySwitch />
    </div>
  );
}

/** On Orders: whether new orders can reach you, with the switch. */
export function DutyCard() {
  const { t } = useTranslation();
  const duty = useDuty();
  if (!duty) return null;
  return (
    <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-group border border-mist px-4 py-3.5">
      {duty.onDuty ? (
        <CheckIcon className="shrink-0 text-ice" />
      ) : (
        <PauseIcon className="shrink-0 text-haze" />
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {duty.onDuty ? t('volunteer.availableTitle') : t('volunteer.offDutyTitle')}
        </p>
        <p className="text-sm text-haze">
          {duty.onDuty ? t('volunteer.availableBody') : t('volunteer.offDutyBody')}
        </p>
      </div>
      <DutySwitch />
    </div>
  );
}
