// Missions (MIS-1, MRQ-1…3): what's coming up, what neighbours are asking for (most wanted
// first, so managers see demand), and what finished. Anyone can ask; managers can host.
import { useTranslation } from 'react-i18next';
import { ButtonLink } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useMissionAsks, useMissions } from '../../lib/mission-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { AreaHeading } from './area-heading.tsx';
import { AskItem } from './ask-item.tsx';
import { MissionItem } from './mission-item.tsx';
import type { ReactNode } from 'react';

function Section({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <section className="mt-9">
      <h2 className="sign text-xl">{title}</h2>
      {children.length > 0 ? (
        <div className="mt-2 grid gap-x-10 border-t border-mist/70 lg:grid-cols-2 2xl:grid-cols-3 [&>*]:border-b [&>*]:border-mist/70">
          {children}
        </div>
      ) : (
        <p className="mt-2 text-haze">{empty}</p>
      )}
    </section>
  );
}

export function MissionsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const current = useCurrentArea();
  const missions = useMissions(current.areaId);
  const asks = useMissionAsks(current.areaId);
  const canHost =
    me.data?.role === 'ADMIN' ||
    (me.data?.role === 'MANAGER' &&
      current.areaId !== null &&
      me.data.managerOf.includes(current.areaId));

  const items = missions.data?.items ?? [];
  const upcoming = items
    .filter((mission) => mission.state === 'OPEN')
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const finished = items.filter((mission) => mission.state === 'FINISHED');
  const allAsks = asks.data?.items ?? [];
  const openAsks = allAsks
    .filter((ask) => ask.state === 'OPEN')
    .sort((a, b) => b.supporters - a.supporters);
  const closedAsks = allAsks.filter((ask) => ask.state !== 'OPEN');
  const error = missions.error ?? asks.error;

  return (
    <Screen tabs>
      <AreaHeading current={current} title={t('nav.missions')} />
      <div className="mt-5 flex flex-wrap gap-3">
        {canHost ? (
          <ButtonLink to="/missions/new" variant="lit">
            {t('missions.host')}
          </ButtonLink>
        ) : null}
        <ButtonLink to="/missions/ask">{t('asks.askCta')}</ButtonLink>
      </div>
      <p className="mt-3 max-w-2xl text-sm text-haze">
        {canHost ? t('missions.hostHint') : t('asks.askHint')}
      </p>

      {error ? (
        <div className="mt-6">
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(error))}
          </Notice>
        </div>
      ) : missions.isPending || asks.isPending ? (
        <ListSkeleton rows={4} />
      ) : (
        <>
          <Section title={t('missions.upcoming')} empty={t('missions.upcomingEmpty')}>
            {upcoming.map((mission) => (
              <MissionItem key={mission.missionId} mission={mission} />
            ))}
          </Section>
          <Section title={t('asks.title')} empty={t('asks.empty')}>
            {openAsks.map((ask) => (
              <AskItem key={ask.requestId} ask={ask} canDecide={canHost} />
            ))}
          </Section>
          <Section title={t('missions.finishedTitle')} empty={t('missions.finishedEmpty')}>
            {[
              ...finished.map((mission) => (
                <MissionItem key={mission.missionId} mission={mission} />
              )),
              ...closedAsks.map((ask) => (
                <AskItem key={ask.requestId} ask={ask} canDecide={false} />
              )),
            ]}
          </Section>
        </>
      )}
    </Screen>
  );
}
