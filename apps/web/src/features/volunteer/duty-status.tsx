// On duty is a volunteer's "online" switch: offers only go to approved volunteers who are on
// duty nearby (MAT-1). These make it visible everywhere, not only in Me → Settings.
// Going on duty itself stays in the profile, because it reads the location once (SAF-8).
import type { Me } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CheckIcon, PauseIcon } from '../../components/ui/icons.tsx';
import { useMe } from '../../lib/queries.ts';
import { setDrawer } from '../../lib/sidebar.ts';
import { formatTime } from '../../lib/time.ts';

/** The volunteer part of Me, only for approved volunteers who can take requests. */
function activeVolunteer(me: Me | undefined) {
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

/** On Nearby, for an approved volunteer who is off duty: the reason no requests arrive. */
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
      <Link
        to="/settings#volunteer"
        className="lit inline-flex min-h-11 items-center rounded-field px-4 font-semibold"
      >
        {t('volunteer.goOnDuty')}
      </Link>
    </div>
  );
}
