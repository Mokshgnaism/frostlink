// A mission in the feed or the list: its sign and title, when and where, and a slice of its
// own Warm Street as the progress bar (plan §2). Full-width with a rule, not a floating card.
import type { MissionSummary } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MissionSign } from '../../components/mission-sign.tsx';
import { CheckIcon } from '../../components/ui/icons.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { WarmStreet } from '../../components/warm-street.tsx';
import { formatWhen } from '../../lib/time.ts';

export function useProgressLabel() {
  const { t } = useTranslation();
  return (mission: Pick<MissionSummary, 'confirmed' | 'goal' | 'unit'>) =>
    t('missions.progress', {
      confirmed: mission.confirmed,
      goal: mission.goal,
      unit: t(`missionUnit.${mission.unit}`, { count: mission.goal }),
    });
}

/** The role with places left, so the item says what you could do. */
function openRole(mission: MissionSummary) {
  return mission.roles.find((role) => role.taken < role.places);
}

export function MissionItem({ mission }: { mission: MissionSummary }) {
  const { t } = useTranslation();
  const progress = useProgressLabel();
  const role = openRole(mission);
  const finished = mission.state === 'FINISHED';
  return (
    <Link
      to={`/missions/${mission.missionId}`}
      className="block py-5 transition-colors hover:bg-fog/50 focus-visible:-outline-offset-3"
    >
      <div className="flex gap-3.5">
        <MissionSign type={mission.type} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="sign text-lg leading-snug">{mission.title}</p>
          <p className="mt-0.5 text-sm text-haze">
            {t(`missionType.${mission.type}`)},{' '}
            {t('missions.hostedBy', { name: mission.host.displayName || t('missions.someone') })}
          </p>
        </div>
      </div>
      <div className="mt-3 overflow-hidden rounded-lg">
        <WarmStreet
          variant="strip"
          seed={mission.missionId}
          goal={mission.goal}
          confirmed={mission.confirmed}
          label={progress(mission)}
        />
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold">{progress(mission)}</span>
        {finished ? (
          <StatusBadge tone="ok">{t('missions.finished')}</StatusBadge>
        ) : (
          <span className="text-haze">{formatWhen(mission.startsAt)}</span>
        )}
      </div>
      {!finished ? (
        <p className="mt-1 text-sm text-haze">
          {mission.placeName}
          {role ? (
            <>
              {'. '}
              <span className="text-frost">
                {t('missions.placesLeft', { role: role.name, count: role.places - role.taken })}
              </span>
            </>
          ) : (
            <>
              {'. '}
              <span className="inline-flex items-center gap-1">
                <CheckIcon size={14} /> {t('missions.rolesFull')}
              </span>
            </>
          )}
        </p>
      ) : null}
    </Link>
  );
}
