// Nearby (plan §2–4): what your area is doing about the cold. The area's street shows every
// window lit across its missions; below it, missions, requests and results, newest first.
// Never here: help requests, anyone's location, the people being helped (plan §4).
import type { MissionAsk, MissionSummary } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { WarmStreet } from '../../components/warm-street.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useMissionAsks, useMissions } from '../../lib/mission-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { AreaHeading } from '../missions/area-heading.tsx';
import { AskItem } from '../missions/ask-item.tsx';
import { MissionItem } from '../missions/mission-item.tsx';

type FeedEntry =
  | { kind: 'mission'; at: string; mission: MissionSummary }
  | { kind: 'ask'; at: string; ask: MissionAsk };

function feedOf(missions: MissionSummary[], asks: MissionAsk[]): FeedEntry[] {
  return [
    ...missions.map((mission) => ({
      kind: 'mission' as const,
      at: mission.finishedAt ?? mission.createdAt,
      mission,
    })),
    // Hosted requests are shown by their mission; declined ones only on the Missions tab.
    ...asks
      .filter((ask) => ask.state === 'OPEN')
      .map((ask) => ({ kind: 'ask' as const, at: ask.createdAt, ask })),
  ].sort((a, b) => b.at.localeCompare(a.at));
}

export function NearbyPage() {
  const { t } = useTranslation();
  const me = useMe();
  const current = useCurrentArea();
  const missions = useMissions(current.areaId);
  const asks = useMissionAsks(current.areaId);
  const canDecide =
    me.data?.role === 'ADMIN' ||
    (me.data?.role === 'MANAGER' &&
      current.areaId !== null &&
      me.data.managerOf.includes(current.areaId));

  const missionItems = missions.data?.items ?? [];
  const goal = missionItems.reduce((sum, mission) => sum + mission.goal, 0);
  const confirmed = missionItems.reduce(
    (sum, mission) => sum + Math.min(mission.confirmed, mission.goal),
    0,
  );
  const feed = feedOf(missionItems, asks.data?.items ?? []);
  const error = missions.error ?? asks.error;

  return (
    <Screen tabs>
      {current.isPending ? (
        <Loading />
      ) : (
        <>
          <AreaHeading current={current} title={t('nearby.title')} />
          <figure className="mt-5">
            <WarmStreet
              seed={current.areaId ?? 'area'}
              goal={Math.max(goal, 1)}
              confirmed={confirmed}
              label={t('nearby.streetLabel', { confirmed, goal })}
            />
            <figcaption className="mt-2 text-haze">
              {goal > 0
                ? t('nearby.streetCaption', { count: missionItems.length, confirmed, goal })
                : t('nearby.streetEmpty')}
            </figcaption>
          </figure>

          {error ? (
            <div className="mt-6">
              <Notice tone="danger" icon={<WarningIcon />}>
                {t(errorKey(error))}
              </Notice>
            </div>
          ) : missions.isPending || asks.isPending ? (
            <Loading />
          ) : feed.length === 0 ? (
            <section className="mt-8 rounded-group bg-fog p-5">
              <h2 className="sign text-xl">{t('nearby.emptyTitle')}</h2>
              <p className="mt-1 text-haze">{t('nearby.emptyBody')}</p>
              <ButtonLink to="/missions/ask" variant="lit" className="mt-4">
                {t('asks.askCta')}
              </ButtonLink>
            </section>
          ) : (
            <section
              className="mt-6 divide-y divide-mist/70 border-t border-mist/70"
              aria-label={t('nearby.feedLabel')}
            >
              {feed.map((entry) =>
                entry.kind === 'mission' ? (
                  <MissionItem key={entry.mission.missionId} mission={entry.mission} />
                ) : (
                  <AskItem key={entry.ask.requestId} ask={entry.ask} canDecide={canDecide} />
                ),
              )}
            </section>
          )}

          <p className="mt-10 text-sm text-haze">{t('app.notEmergency')}</p>
        </>
      )}
    </Screen>
  );
}
