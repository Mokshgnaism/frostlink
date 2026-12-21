// The top of Me: who you are and what you've done, read in one glance. Counts are plain numbers
// with words under them; the volunteer level is a badge with text, never colour alone.
import type { Me } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TypeSign } from '../../components/report-plate.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { PlusIcon } from '../../components/ui/icons.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { useIncidents } from '../../lib/incident-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { formatDate } from '../../lib/time.ts';
import { LevelBadge, volunteerLevel } from '../volunteer/volunteer-status.tsx';

function Count({ value, label }: { value: number; label: string }) {
  return (
    <div>
      <p className="sign text-xl leading-none">{value}</p>
      <p className="mt-1 text-sm text-haze">{label}</p>
    </div>
  );
}

export function ProfileHeader({ me }: { me: Me }) {
  const { t } = useTranslation();
  const mine = useIncidents('MINE');
  const name = me.displayName || t('missions.someone');
  const level = volunteerLevel(me);
  return (
    <header className="flex items-center gap-5 sm:gap-8">
      <Avatar name={name} size={88} />
      <div className="min-w-0 flex-1">
        <h1 className="sign truncate text-2xl">{name}</h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {me.role !== 'MEMBER' ? (
            <span className="rounded-full border border-mist px-2.5 py-0.5 text-sm font-semibold">
              {t(`me.role.${me.role}`)}
            </span>
          ) : null}
          {level ? <LevelBadge level={level} /> : null}
        </div>
        <div className="mt-4 flex gap-7">
          <Count value={mine.data?.items.length ?? 0} label={t('profile.reports')} />
          <Count value={me.openReports} label={t('profile.open')} />
          {me.volunteer ? (
            <Count value={me.volunteer.confirmedJobs} label={t('profile.jobsDone')} />
          ) : null}
        </div>
      </div>
    </header>
  );
}

/** My reports as a grid of tiles, newest first, like a profile's posts. */
export function ProfileActivity() {
  const { t } = useTranslation();
  const me = useMe();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  const mine = useIncidents('MINE');
  if (mine.isPending) return <ListSkeleton rows={3} />;
  const items = mine.data?.items ?? [];
  if (items.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="sign text-xl">{t('profile.noReportsTitle')}</p>
        <p className="mt-1 text-haze">{t('profile.noReportsBody')}</p>
        {isManager ? null : (
          <Link
            to="/report"
            className="lit mt-5 inline-flex min-h-12 items-center gap-2 rounded-field px-5 font-semibold"
          >
            <PlusIcon size={20} />
            {t('incidents.report')}
          </Link>
        )}
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-group border border-mist bg-mist sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
      {items.map((incident) => (
        <li key={incident.incidentId}>
          <Link
            to={`/incidents/${incident.incidentId}`}
            className="flex aspect-square flex-col justify-between bg-night p-3.5 transition-colors hover:bg-fog"
          >
            <TypeSign type={incident.type} size="sm" />
            <span className="min-w-0">
              <span className="block truncate font-semibold">
                {t(`category.${incident.category}`)}
              </span>
              <span className="block truncate text-sm text-haze">
                {t(`incidentState.${incident.state}`)}
              </span>
              <span className="block text-xs text-haze">{formatDate(incident.createdAt)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
