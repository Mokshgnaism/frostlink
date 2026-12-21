// Nearby (plan §2–4): what your area is doing about the cold, as a feed. On top, stories for what
// you can act on now; then posts (missions with their Warm Street, neighbours' requests), newest
// first. (21 Dec: the Nearby box with the area's street was removed; location is in Profile.)
// Never here: other people's help requests, anyone's location, the people being helped (plan §4).
import {
  haversineMetres,
  type IncidentSummary,
  type LatLng,
  type MissionAsk,
  type MissionSummary,
} from '@frostlink/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MissionSign } from '../../components/mission-sign.tsx';
import { TypeSign } from '../../components/report-plate.tsx';
import { ButtonLink } from '../../components/ui/button.tsx';
import { PlusIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { FeedSkeleton } from '../../components/ui/skeleton.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useHere } from '../../lib/here.ts';
import { useIncidents } from '../../lib/incident-queries.ts';
import { useMissionAsks, useMissions } from '../../lib/mission-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { AskItem } from '../missions/ask-item.tsx';
import { DutyBanner } from '../volunteer/duty-status.tsx';
import { MissionPost } from './mission-post.tsx';
import { Stories, type Story } from './stories.tsx';

type FeedEntry =
  | { kind: 'mission'; at: string; mission: MissionSummary; distanceM: number | null }
  | { kind: 'ask'; at: string; ask: MissionAsk; distanceM: null };

type FeedFilter = 'ALL' | 'MISSIONS' | 'ASKS';

/** How far around you to look; null is everything in the area (decided 21 Dec). */
const RADII = [null, 1000, 3000, 5000] as const;
type Radius = (typeof RADII)[number];

/**
 * Newest first; once we know where you are (GPS on Home), missions with a venue come first,
 * nearest first, and a radius keeps only the missions within it.
 */
function feedOf(
  missions: MissionSummary[],
  asks: MissionAsk[],
  origin: LatLng | null,
  radius: Radius,
): FeedEntry[] {
  const entries: FeedEntry[] = [
    ...missions.map((mission) => ({
      kind: 'mission' as const,
      at: mission.finishedAt ?? mission.createdAt,
      mission,
      distanceM: origin && mission.point ? haversineMetres(origin, mission.point) : null,
    })),
    // Hosted requests are shown by their mission; declined ones only on the Missions tab.
    ...asks
      .filter((ask) => ask.state === 'OPEN')
      .map((ask) => ({ kind: 'ask' as const, at: ask.createdAt, ask, distanceM: null })),
  ];
  const kept =
    radius === null
      ? entries
      : entries.filter((entry) => entry.distanceM !== null && entry.distanceM <= radius);
  return kept.sort((a, b) => {
    if (a.distanceM !== null && b.distanceM !== null) return a.distanceM - b.distanceM;
    if (a.distanceM !== null) return -1;
    if (b.distanceM !== null) return 1;
    return b.at.localeCompare(a.at);
  });
}

function RadiusChips({ value, onChange }: { value: Radius; onChange: (next: Radius) => void }) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={t('nearby.radiusLabel')} className="flex flex-wrap gap-2">
      {RADII.map((radius) => {
        const chosen = radius === value;
        return (
          <button
            key={String(radius)}
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={() => {
              onChange(radius);
            }}
            className={`min-h-10 rounded-full border px-4 text-sm font-semibold transition-colors ${
              chosen ? 'border-lamp bg-lamp text-night' : 'border-mist text-frost hover:bg-fog'
            }`}
          >
            {radius === null ? t('nearby.radiusAll') : t('nearby.radiusKm', { km: radius / 1000 })}
          </button>
        );
      })}
    </div>
  );
}

const FINAL = new Set(['RESOLVED', 'UNMET', 'CANCELLED']);

function useStories(missions: MissionSummary[]): Story[] {
  const { t } = useTranslation();
  const me = useMe();
  const isVolunteer =
    me.data?.volunteer?.status === 'APPROVED' || me.data?.volunteer?.status === 'TRUSTED';
  // Managers don't ask for help or take requests (21 Dec): their stories are missions only.
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  const mine = useIncidents('MINE');
  const offers = useIncidents('OFFERS', isVolunteer);
  const incidentStory = (incident: IncidentSummary, prefix: string): Story => ({
    key: `${prefix}-${incident.incidentId}`,
    to: `/incidents/${incident.incidentId}`,
    label: t(`category.${incident.category}`),
    lit: true,
    icon: <TypeSign type={incident.type} size="sm" />,
  });
  const forHelpers: Story[] = isManager
    ? []
    : [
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
      ];
  return [
    ...forHelpers,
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

/** The feed. Home passes `lead`: your numbers and the ways to help, shown above the feed. */
export function NearbyPage({
  lead,
}: {
  lead?: (current: ReturnType<typeof useCurrentArea>) => ReactNode;
}) {
  const { t } = useTranslation();
  const me = useMe();
  const current = useCurrentArea();
  const missions = useMissions(current.areaId);
  const asks = useMissionAsks(current.areaId);
  const [filter, setFilter] = useState<FeedFilter>('ALL');
  const [radius, setRadius] = useState<Radius>(null);
  const here = useHere();
  const origin = here?.kind === 'GPS' ? here.point : null;
  const canDecide =
    me.data?.role === 'ADMIN' ||
    (me.data?.role === 'MANAGER' &&
      current.areaId !== null &&
      me.data.managerOf.includes(current.areaId));

  const missionItems = missions.data?.items ?? [];
  const stories = useStories(missionItems);
  const feed = feedOf(missionItems, asks.data?.items ?? [], origin, origin ? radius : null).filter(
    (entry) =>
      filter === 'ALL' ||
      (filter === 'MISSIONS' && entry.kind === 'mission') ||
      (filter === 'ASKS' && entry.kind === 'ask'),
  );
  const error = missions.error ?? asks.error;
  const loading = current.isPending || missions.isPending || asks.isPending;

  return (
    <Screen tabs>
      {current.isPending ? (
        <FeedSkeleton />
      ) : (
        <>
          {lead ? <div className="mb-6">{lead(current)}</div> : null}
          <Stories label={t('feed.storiesLabel')} stories={stories} />
          <DutyBanner />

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
            {origin ? (
              <div className="mt-4">
                <RadiusChips value={radius} onChange={setRadius} />
              </div>
            ) : null}
          </div>

          {error ? (
            <div className="mt-6">
              <Notice tone="danger" icon={<WarningIcon />}>
                {t(errorKey(error))}
              </Notice>
            </div>
          ) : loading ? (
            <FeedSkeleton posts={2} />
          ) : feed.length === 0 && radius !== null && origin ? (
            <p className="mt-8 max-w-2xl text-haze">
              {t('nearby.noneWithin', { km: radius / 1000 })}
            </p>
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
                  <MissionPost
                    key={entry.mission.missionId}
                    mission={entry.mission}
                    distanceM={entry.distanceM}
                  />
                ) : (
                  <div key={entry.ask.requestId} className="border-b border-mist">
                    <AskItem ask={entry.ask} canDecide={canDecide} />
                  </div>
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
