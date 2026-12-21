// "My reports" and "Offers for me" (STA-2, MAT-2); managers also see their area. Each row links
// to the incident page, where the buttons are. Only rounded positions are ever listed (SAF-3).
import type { IncidentSummary } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { TypeSign } from '../../components/report-plate.tsx';
import { ButtonLink } from '../../components/ui/button.tsx';
import { ChevronIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { errorKey } from '../../lib/api.ts';
import { useIncidents, type IncidentListView } from '../../lib/incident-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { formatTime } from '../../lib/time.ts';
import { IncidentStateBadge } from './incident-page.tsx';

function IncidentRow({ incident, view }: { incident: IncidentSummary; view: IncidentListView }) {
  const { t } = useTranslation();
  return (
    <li>
      <Link
        to={`/incidents/${incident.incidentId}`}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-mist/40"
      >
        <TypeSign type={incident.type} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t(`category.${incident.category}`)}</p>
          <p className="text-sm text-haze">
            {view === 'OFFERS' && incident.roughDistanceM != null
              ? t('incident.distance', { km: (incident.roughDistanceM / 1000).toFixed(1) })
              : t('incidents.reportedAt', { time: formatTime(incident.createdAt) })}
          </p>
          <div className="mt-1.5">
            <IncidentStateBadge state={incident.state} />
          </div>
        </div>
        <ChevronIcon size={20} className="text-haze" />
      </Link>
    </li>
  );
}

export function IncidentsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const isManager = me.data?.role === 'MANAGER' || me.data?.role === 'ADMIN';
  const isVolunteer =
    me.data?.volunteer?.status === 'APPROVED' || me.data?.volunteer?.status === 'TRUSTED';
  const views: IncidentListView[] = [
    'MINE',
    ...(isVolunteer ? (['OFFERS'] as const) : []),
    ...(isManager ? (['AREA'] as const) : []),
  ];
  const requested = params.get('view') as IncidentListView | null;
  const view: IncidentListView = requested && views.includes(requested) ? requested : 'MINE';
  const list = useIncidents(view, !me.isPending);

  return (
    <Screen tabs title={t('incidents.title')}>
      {views.length > 1 ? (
        <div className="mb-5">
          <Tabs
            label={t('incidents.title')}
            value={view}
            onChange={(option) => {
              setParams({ view: option }, { replace: true });
            }}
            items={views.map((option) => ({ value: option, label: t(`incidents.view.${option}`) }))}
          />
        </div>
      ) : null}

      {list.isPending ? (
        <ListSkeleton />
      ) : list.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(list.error))}
        </Notice>
      ) : list.data.items.length === 0 ? (
        <div className="space-y-4">
          <p className="text-haze">{t(`incidents.empty.${view}`)}</p>
          {view === 'MINE' && !isManager ? (
            <ButtonLink to="/report" variant="lit">
              {t('incidents.report')}
            </ButtonLink>
          ) : null}
        </div>
      ) : (
        <ul className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
          {list.data.items.map((incident) => (
            <IncidentRow key={incident.incidentId} incident={incident} view={view} />
          ))}
        </ul>
      )}
    </Screen>
  );
}
