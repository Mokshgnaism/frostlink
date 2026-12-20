// Nearby (plan §2–4): what your area is doing about the cold, as a feed. On top, stories for what
// you can act on now; then posts (missions with their Warm Street, neighbours' requests), newest
// first. The area's street sits beside the feed on wide screens and above it on phones.
// Never here: other people's help requests, anyone's location, the people being helped (plan §4).
import type { IncidentSummary, MissionAsk, MissionSummary } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { MissionSign } from '../../components/mission-sign.tsx';
import { TypeSign } from '../../components/report-plate.tsx';
import { ButtonLink } from '../../components/ui/button.tsx';
import { PlusIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { FeedSkeleton, Skeleton } from '../../components/ui/skeleton.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { WarmStreet } from '../../components/warm-street.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useIncidents } from '../../lib/incident-queries.ts';
import { useMissionAsks, useMissions } from '../../lib/mission-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { AreaHeading } from '../missions/area-heading.tsx';
import { AskItem } from '../missions/ask-item.tsx';
import { MissionPost } from './mission-post.tsx';
import { Stories, type Story } from './stories.tsx';

type FeedEntry =
  | { kind: 'mission'; at: string; mission: MissionSummary }
  | { kind: 'ask'; at: string; ask: MissionAsk };

type FeedFilter = 'ALL' | 'MISSIONS' | 'ASKS';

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

const FINAL = new Set(['RESOLVED', 'UNMET', 'CANCELLED']);

function useStories(missions: MissionSummary[]): Story[] {
  const { t } = useTranslation();
  const me = useMe();
  const isVolunteer =
    me.data?.volunteer?.status === 'APPROVED' || me.data?.volunteer?.status === 'TRUSTED';
  const mine = useIncidents('MINE');
  const offers = useIncidents('OFFERS', isVolunteer);
  const incidentStory = (incident: IncidentSummary, prefix: string): Story => ({
    key: `${prefix}-${incident.incidentId}`,
    to: `/incidents/${incident.incidentId}`,
    label: t(`category.${incident.category}`),
    lit: true,
    icon: <TypeSign type={incident.type} size="sm" />,
  });
  return [
    {
      key: 'report',
      to: '/report',
      label: t('feed.storyReport'),
      lit: false,
      icon: <PlusIcon size={28} />,
    },
    ...(offers.data?.items ?? [])
      .filter((incident) => incident.state === 'OPEN')
      .slice(0, 4)
      .map((incident) => incidentStory(incident, 'offer')),
    ...(mine.data?.items ?? [])
      .filter((incident) => !FINAL.has(incident.state))
      .slice(0, 3)
      .map((incident) => incidentStory(incident, 'mine')),
    ...missions
      .filter((mission) => mission.state === 'OPEN')
      .slice(0, 8)
      .map((mission) => ({
        key: `mission-${mission.missionId}`,
        to: `/missions/${mission.missionId}`,
        label: mission.title,
        lit: mission.roles.some((role) => role.taken < role.places),
        icon: <MissionSign type={mission.type} size="sm" />,
      })),
  ];
}

function AreaStreet({ missions }: { missions: MissionSummary[] }) {
  const { t } = useTranslation();
  const goal = missions.reduce((sum, mission) => sum + mission.goal, 0);
  const confirmed = missions.reduce(
    (sum, mission) => sum + Math.min(mission.confirmed, mission.goal),
    0,
  );
  // No missions yet: say so, rather than draw an empty street.
  if (goal === 0) return <p className="text-haze">{t('nearby.streetEmpty')}</p>;
  return (
    <figure className="max-w-2xl">
      <div className="overflow-hidden rounded-group border border-mist bg-fog">
        <WarmStreet
          seed="area"
          goal={goal}
          confirmed={confirmed}
          label={t('nearby.streetLabel', { confirmed, goal })}
        />
      </div>
      <figcaption className="mt-2 text-sm text-haze">
        {t('nearby.streetCaption', { count: missions.length, confirmed, goal })}
      </figcaption>
    </figure>
  );
}

function Aside({
  current,
  missions,
}: {
  current: ReturnType<typeof useCurrentArea>;
  missions: MissionSummary[];
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <AreaHeading current={current} title={t('nearby.title')} />
      <AreaStreet missions={missions} />
      <div className="space-y-1 text-sm">
        <Link
          to="/missions/ask"
          className="block font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
        >
          {t('asks.askCta')}
        </Link>
        <Link
          to="/missions"
          className="block font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
        >
          {t('feed.allMissions')}
        </Link>
      </div>
      <p className="text-sm text-haze">{t('app.notEmergency')}</p>
    </div>
  );
}

export function NearbyPage() {
  const { t } = useTranslation();
  const me = useMe();
  const current = useCurrentArea();
  const missions = useMissions(current.areaId);
  const asks = useMissionAsks(current.areaId);
  const [filter, setFilter] = useState<FeedFilter>('ALL');
  const canDecide =
    me.data?.role === 'ADMIN' ||
    (me.data?.role === 'MANAGER' &&
      current.areaId !== null &&
      me.data.managerOf.includes(current.areaId));

  const missionItems = missions.data?.items ?? [];
  const stories = useStories(missionItems);
  const feed = feedOf(missionItems, asks.data?.items ?? []).filter(
    (entry) =>
      filter === 'ALL' ||
      (filter === 'MISSIONS' && entry.kind === 'mission') ||
      (filter === 'ASKS' && entry.kind === 'ask'),
  );
  const error = missions.error ?? asks.error;
  const loading = current.isPending || missions.isPending || asks.isPending;

  return (
    <Screen tabs aside={<Aside current={current} missions={missionItems} />}>
      {current.isPending ? (
        <FeedSkeleton />
      ) : (
        <>
          <Stories label={t('feed.storiesLabel')} stories={stories} />

          <div className="mt-6 xl:hidden">
            <AreaHeading current={current} title={t('nearby.title')} />
            <div className="mt-4">
              {loading ? (
                <Skeleton className="aspect-[3/1] w-full rounded-group" />
              ) : (
                <AreaStreet missions={missionItems} />
              )}
            </div>
          </div>

          <div className="mt-6">
            <Tabs
              label={t('nearby.feedLabel')}
              value={filter}
              onChange={setFilter}
              items={[
                { value: 'ALL', label: t('feed.all') },
                { value: 'MISSIONS', label: t('nav.missions') },
                { value: 'ASKS', label: t('feed.asks') },
              ]}
            />
          </div>

          {error ? (
            <div className="mt-6">
              <Notice tone="danger" icon={<WarningIcon />}>
                {t(errorKey(error))}
              </Notice>
            </div>
          ) : loading ? (
            <FeedSkeleton posts={2} />
          ) : feed.length === 0 ? (
            <section className="mt-8 max-w-2xl rounded-group border border-mist p-5">
              <h2 className="sign text-xl">{t('nearby.emptyTitle')}</h2>
              <p className="mt-1 text-haze">{t('nearby.emptyBody')}</p>
              <ButtonLink to="/missions/ask" variant="lit" className="mt-4">
                {t('asks.askCta')}
              </ButtonLink>
            </section>
          ) : (
            <section
              aria-label={t('nearby.feedLabel')}
              className="grid gap-x-10 lg:grid-cols-2 2xl:grid-cols-3"
            >
              {feed.map((entry) =>
                entry.kind === 'mission' ? (
                  <MissionPost key={entry.mission.missionId} mission={entry.mission} />
                ) : (
                  <div key={entry.ask.requestId} className="border-b border-mist">
                    <AskItem ask={entry.ask} canDecide={canDecide} />
                  </div>
                ),
              )}
            </section>
          )}

          <p className="mt-10 text-sm text-haze xl:hidden">{t('app.notEmergency')}</p>
        </>
      )}
    </Screen>
  );
}
