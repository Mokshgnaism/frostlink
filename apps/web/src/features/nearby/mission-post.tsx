// A mission as a feed post: who hosts it and when, its Warm Street as the picture, how far it
// has come, and what you can do. Posts are divided by a line, not boxed as cards.
import type { MissionSummary } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MissionSign } from '../../components/mission-sign.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { ClockIcon } from '../../components/ui/icons.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { WarmStreet } from '../../components/warm-street.tsx';
import { formatAgo, formatWhen } from '../../lib/time.ts';
import { useProgressLabel } from '../missions/mission-item.tsx';

export function MissionPost({
  mission,
  distanceM = null,
}: {
  mission: MissionSummary;
  /** From where you are (Home's GPS) to the venue, when both are known. */
  distanceM?: number | null;
}) {
  const { t } = useTranslation();
  const progress = useProgressLabel();
  const host = mission.host.displayName || t('missions.someone');
  const finished = mission.state === 'FINISHED';
  const role = mission.roles.find((candidate) => candidate.taken < candidate.places);
  const to = `/missions/${mission.missionId}`;

  return (
    <article className="border-b border-mist py-5">
      <header className="flex items-center gap-3">
        <Avatar name={host} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{host}</p>
          <p className="truncate text-sm text-haze">
            {t('feed.hosted', {
              type: t(`missionType.${mission.type}`),
              ago: formatAgo(mission.finishedAt ?? mission.createdAt),
            })}
          </p>
        </div>
        {distanceM !== null ? (
          <span className="shrink-0 rounded-full border border-mist px-2.5 py-1 text-sm font-semibold">
            {distanceM < 1000
              ? t('feed.metresAway', { metres: Math.max(100, Math.round(distanceM / 100) * 100) })
              : t('feed.kmAway', { km: (distanceM / 1000).toFixed(1) })}
          </span>
        ) : null}
        <MissionSign type={mission.type} size="sm" />
      </header>

      <Link
        to={to}
        className="mt-4 block overflow-hidden rounded-group border border-mist bg-fog"
        aria-label={mission.title}
      >
        <WarmStreet
          seed={mission.missionId}
          goal={mission.goal}
          confirmed={mission.confirmed}
          label={progress(mission)}
        />
      </Link>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <p className="sign text-lg">{progress(mission)}</p>
        {finished ? (
          <StatusBadge tone="ok">{t('missions.finished')}</StatusBadge>
        ) : (
          <Link
            to={to}
            className="inline-flex min-h-10 items-center rounded-full bg-frost px-4 text-sm font-bold text-night hover:bg-white"
          >
            {role ? t('feed.join') : t('feed.pledge')}
          </Link>
        )}
      </div>

      <Link to={to} className="mt-1.5 block">
        <span className="font-semibold">{mission.title}</span>
      </Link>
      {!finished ? (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-haze">
          <ClockIcon size={16} />
          {formatWhen(mission.startsAt)}, {mission.placeName}
        </p>
      ) : null}
      {!finished && role ? (
        <p className="mt-1 text-sm text-frost">
          {t('missions.placesLeft', { role: role.name, count: role.places - role.taken })}
        </p>
      ) : null}
    </article>
  );
}
