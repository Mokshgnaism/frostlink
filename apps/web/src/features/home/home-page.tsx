// Home: the three report types first (the app's one job), then the person's own FrostLink.
import { REPORT_TYPES } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { ReportPlate } from '../../components/report-plate.tsx';
import { Group, RowLink } from '../../components/ui/group.tsx';
import { HomeIcon, PersonIcon, ShieldIcon } from '../../components/ui/icons.tsx';
import { Loading, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useMe } from '../../lib/queries.ts';
import { LevelBadge, volunteerLevel } from '../volunteer/volunteer-status.tsx';

export function HomePage() {
  const { t } = useTranslation();
  const me = useMe();

  return (
    <Screen>
      <h1 className="sign text-2xl">{t('home.prompt')}</h1>
      <p className="mt-1 text-haze">{t('home.promptHint')}</p>

      <nav className="mt-5 space-y-2.5" aria-label={t('home.prompt')}>
        {REPORT_TYPES.map((type) => (
          <ReportPlate key={type} type={type} />
        ))}
      </nav>

      {me.isPending ? (
        <Loading />
      ) : me.data ? (
        <>
          <Group title={t('home.yourself')}>
            <RowLink
              to="/me#home"
              icon={<HomeIcon />}
              label={t('home.homeAlerts')}
              value={
                me.data.home ? (
                  <StatusBadge tone="ok">{t('home.homeAlertsOn')}</StatusBadge>
                ) : (
                  t('home.homeAlertsOff')
                )
              }
            />
            <RowLink
              to={me.data.volunteer ? '/me#volunteer' : '/volunteer/apply'}
              icon={<PersonIcon />}
              label={t('home.volunteer')}
              value={(() => {
                const level = volunteerLevel(me.data);
                return level ? <LevelBadge level={level} /> : t('volunteer.notApplied');
              })()}
            />
          </Group>

          {me.data.role !== 'MEMBER' ? (
            <Group title={t('home.manage')}>
              <RowLink
                to="/manage/volunteers"
                icon={<ShieldIcon />}
                label={t('home.reviewVolunteers')}
              />
              {me.data.role === 'ADMIN' ? (
                <RowLink to="/admin" icon={<ShieldIcon />} label={t('home.managers')} />
              ) : null}
            </Group>
          ) : null}
        </>
      ) : null}

      <p className="mt-10 text-sm text-haze">{t('app.notEmergency')}</p>
    </Screen>
  );
}
