// Managers' list of volunteers in their areas (TRU-2), waiting applications first.
import {
  VOLUNTEER_LIST_STATUSES,
  type VolunteerListStatus,
  type VolunteerSummary,
} from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '../../components/ui/button.tsx';
import { ChoiceGroup } from '../../components/ui/fields.tsx';
import { ChevronIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAreas, useMe, useVolunteers } from '../../lib/queries.ts';
import { formatDate } from '../../lib/time.ts';
import { LevelBadge, type VolunteerLevel } from '../volunteer/volunteer-status.tsx';

export function Portrait({
  name,
  url,
  size = 'md',
}: {
  name: string;
  url: string | null;
  size?: 'md' | 'lg';
}) {
  const box = size === 'lg' ? 'size-20 text-2xl' : 'size-12 text-lg';
  return url ? (
    <img src={url} alt="" className={`${box} shrink-0 rounded-field object-cover`} />
  ) : (
    <span
      aria-hidden="true"
      className={`sign grid ${box} shrink-0 place-items-center rounded-field bg-mist`}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function levelOf(volunteer: Pick<VolunteerSummary, 'status' | 'suspended'>): VolunteerLevel {
  return volunteer.suspended ? 'SUSPENDED' : volunteer.status;
}

export function VolunteersPage() {
  const { t } = useTranslation();
  const me = useMe();
  const areas = useAreas();
  const [status, setStatus] = useState<VolunteerListStatus>('APPLICANT');
  const [chosenArea, setChosenArea] = useState<string | undefined>();
  // Admins see every area; managers only theirs (TRU-2). The API needs one area per list.
  const myAreas = (areas.data?.items ?? []).filter(
    (area) => me.data?.role === 'ADMIN' || me.data?.managerOf.includes(area.areaId),
  );
  const areaId = chosenArea ?? myAreas[0]?.areaId;
  const list = useVolunteers({ status, ...(areaId ? { areaId } : {}) }, areaId !== undefined);
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Screen back="/" title={t('manage.title')}>
      {myAreas.length > 1 ? (
        <div className="mb-6">
          <ChoiceGroup
            label={t('manage.area')}
            columns={2}
            value={areaId}
            onChange={setChosenArea}
            options={myAreas.map((area) => ({ value: area.areaId, label: area.name }))}
          />
        </div>
      ) : null}
      <ChoiceGroup
        label={t('manage.show')}
        columns={4}
        value={status}
        onChange={setStatus}
        options={VOLUNTEER_LIST_STATUSES.map((value) => ({
          value,
          label: t(`manage.filter.${value}`),
        }))}
      />

      <div className="mt-6">
        {list.isPending && areaId !== undefined ? (
          <Loading />
        ) : list.error ? (
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(list.error))}
          </Notice>
        ) : items.length === 0 ? (
          <p className="rounded-group bg-fog px-4 py-6 text-haze">{t(`manage.empty.${status}`)}</p>
        ) : (
          <ul className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
            {items.map((volunteer) => (
              <li key={volunteer.userId}>
                <Link
                  to={`/manage/volunteers/${volunteer.userId}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-mist/40"
                >
                  <Portrait name={volunteer.displayName} url={volunteer.photoUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{volunteer.fullName}</span>
                    <span className="block truncate text-sm text-haze">
                      {volunteer.organisation}
                    </span>
                    <span className="block text-sm text-haze">
                      {volunteer.status === 'APPLICANT'
                        ? t('manage.submitted', { date: formatDate(volunteer.submittedAt) })
                        : t('manage.helpsDone', { count: volunteer.confirmedJobs })}
                    </span>
                  </span>
                  <span className="hidden sm:block">
                    <LevelBadge level={levelOf(volunteer)} />
                  </span>
                  <ChevronIcon className="text-haze" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {list.hasNextPage ? (
          <Button
            className="mt-4"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {t('manage.loadMore')}
          </Button>
        ) : null}
      </div>
    </Screen>
  );
}
