// The manager queue (MAN-1): everything waiting for this manager, most urgent first, already
// sorted by the server. Incidents open the incident page (decisions are there); applicants open
// the volunteer page.
import type { ManagerQueueItem } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { TypeSign } from '../../components/report-plate.tsx';
import { ChevronIcon, PersonIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { errorKey } from '../../lib/api.ts';
import { useManagerQueue } from '../../lib/incident-queries.ts';
import { formatTime } from '../../lib/time.ts';

function QueueRow({ item }: { item: ManagerQueueItem }) {
  const { t } = useTranslation();
  const to = item.incident
    ? `/incidents/${item.incident.incidentId}`
    : `/manage/volunteers/${item.volunteer?.userId ?? ''}`;
  const urgent = item.kind === 'DISASTER' || item.kind === 'COMPLAINT';
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-mist/40"
      >
        {item.incident ? (
          <TypeSign type={item.incident.type} size="sm" />
        ) : (
          <PersonIcon className="text-haze" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {item.incident
              ? t(`category.${item.incident.category}`)
              : (item.volunteer?.displayName ?? '')}
          </p>
          <p className="text-sm text-haze">{t('queue.since', { time: formatTime(item.since) })}</p>
          <div className="mt-1.5">
            <StatusBadge tone={urgent ? 'danger' : 'waiting'}>
              {t(`queue.kind.${item.kind}`)}
            </StatusBadge>
          </div>
        </div>
        <ChevronIcon size={20} className="text-haze" />
      </Link>
    </li>
  );
}

export function QueuePage() {
  const { t } = useTranslation();
  const queue = useManagerQueue();
  return (
    <Screen back="/me" title={t('queue.title')}>
      {queue.isPending ? (
        <Loading />
      ) : queue.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(queue.error))}
        </Notice>
      ) : queue.data.items.length === 0 ? (
        <p className="text-haze">{t('queue.empty')}</p>
      ) : (
        <ul className="divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
          {queue.data.items.map((item) => (
            <QueueRow
              key={`${item.kind}-${item.incident?.incidentId ?? item.volunteer?.userId ?? ''}`}
              item={item}
            />
          ))}
        </ul>
      )}
    </Screen>
  );
}
