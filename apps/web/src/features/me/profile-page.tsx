// Profile: name, alerts near home (HOM-1, HOM-5), volunteer duty and preferences (VOL-1, VOL-2).
import { TRAVEL_KM_MAX, TRAVEL_KM_MIN, type JobType, type Me } from '@frostlink/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { LocationFixDial } from '../../components/location-fix.tsx';
import { Button, ButtonLink, TextButton } from '../../components/ui/button.tsx';
import { CheckGroup, TextField } from '../../components/ui/fields.tsx';
import { Group, RowLink } from '../../components/ui/group.tsx';
import { HomeIcon, ShieldIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { endSession } from '../../lib/auth.ts';
import { useMe, useUpdateMe } from '../../lib/queries.ts';
import { formatDate, formatTime } from '../../lib/time.ts';
import { useLocationFix } from '../../lib/use-location-fix.ts';
import { LevelBadge, volunteerLevel } from '../volunteer/volunteer-status.tsx';
import { ProfileActivity, ProfileHeader } from './profile-header.tsx';

function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-20 border-t border-mist/70 pt-8 pb-10 first:border-t-0 first:pt-0"
    >
      {title ? <h2 className="sign mb-4 text-xl">{title}</h2> : null}
      <div>{children}</div>
    </section>
  );
}

function NameSection({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMe();
  const [name, setName] = useState(me.displayName ?? '');
  const changed = name.trim() !== (me.displayName ?? '') && name.trim().length > 0;
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        update.mutate(
          { displayName: name.trim() },
          {
            onSuccess: () => {
              toast(t('me.nameSaved'));
            },
          },
        );
      }}
    >
      <TextField
        label={t('me.name')}
        hint={t('me.nameHint')}
        value={name}
        maxLength={40}
        autoComplete="given-name"
        onChange={(event) => {
          setName(event.target.value);
        }}
        error={update.error ? t(errorKey(update.error)) : undefined}
      />
      <Button type="submit" disabled={!changed || update.isPending}>
        {t('me.saveName')}
      </Button>
    </form>
  );
}

function HomeSection({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMe();
  const gps = useLocationFix();

  if (me.home && gps.state === 'IDLE') {
    return (
      <div className="space-y-4">
        <p className="flex items-center gap-3">
          <StatusBadge tone="ok">{t('home.homeAlertsOn')}</StatusBadge>
        </p>
        <p>{t('me.homeOn')}</p>
        <p className="text-sm text-haze">{t('me.homePrivacy')}</p>
        <div className="flex flex-wrap gap-x-6">
          <TextButton onClick={gps.start}>{t('me.changeHome')}</TextButton>
          <TextButton
            disabled={update.isPending}
            onClick={() => {
              update.mutate(
                { home: null },
                {
                  onSuccess: () => {
                    toast(t('me.homeRemoved'));
                  },
                },
              );
            }}
          >
            {t('me.removeHome')}
          </TextButton>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p>{t('me.homeBody')}</p>
      {gps.state !== 'IDLE' ? (
        <LocationFixDial state={gps.state} fix={gps.fix} readings={gps.readings} decimals={3} />
      ) : null}
      {gps.state === 'DENIED' ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t('location.denied')}
        </Notice>
      ) : gps.state === 'UNAVAILABLE' ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t('location.unavailable')}
        </Notice>
      ) : null}
      <p className="text-sm text-haze">{t('me.homePrivacy')}</p>
      {gps.fix ? (
        <Button
          variant="lit"
          wide
          disabled={update.isPending}
          onClick={() => {
            const fix = gps.fix;
            if (!fix) return;
            gps.stop();
            update.mutate(
              { home: fix.point },
              {
                onSuccess: () => {
                  toast(t('me.homeSaved'));
                  gps.reset();
                },
              },
            );
          }}
        >
          {t('me.saveHome')}
        </Button>
      ) : (
        <Button
          variant={me.volunteer?.approval ? 'quiet' : 'lit'}
          wide
          disabled={gps.state === 'LOCATING'}
          onClick={gps.start}
        >
          <HomeIcon />
          {gps.state === 'LOCATING' ? t('location.locating') : t('location.use')}
        </Button>
      )}
      {update.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(update.error))}
        </Notice>
      ) : null}
    </div>
  );
}

function VolunteerSection({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMe();
  const dutyFix = useLocationFix();
  const [wantsDuty, setWantsDuty] = useState(false);
  const volunteer = me.volunteer;
  const level = volunteerLevel(me);
  const [travelKm, setTravelKm] = useState(volunteer?.preferences.travelKm ?? 3);
  const [offersNow, setOffersNow] = useState<JobType[]>(volunteer?.preferences.offersNow ?? []);

  // Duty reads GPS once, then stops (SAF-8).
  useEffect(() => {
    if (!wantsDuty || dutyFix.state !== 'FIXED' || !dutyFix.fix) return;
    setWantsDuty(false);
    update.mutate(
      { duty: { onDuty: true, base: dutyFix.fix.point } },
      {
        onSuccess: () => {
          toast(t('volunteer.dutyStarted'));
        },
      },
    );
  }, [wantsDuty, dutyFix.state, dutyFix.fix, update, toast, t]);

  if (!volunteer || !level) {
    return (
      <div className="space-y-4">
        <p>{t('volunteer.notAppliedHint')}</p>
        <ButtonLink to="/volunteer/apply" variant="quiet">
          {t('volunteer.notApplied')}
        </ButtonLink>
      </div>
    );
  }

  const approval = volunteer.approval;
  const canWork = (level === 'APPROVED' || level === 'TRUSTED') && approval;

  return (
    <div className="space-y-6">
      <div>
        <LevelBadge level={level} />
        <p className="mt-2 text-haze">
          {t(`volunteer.statusHint.${level}`, {
            area: volunteer.applicationAreaId,
            date: approval ? formatDate(approval.expiresAt) : '',
          })}
        </p>
        {canWork ? (
          <p className="mt-1 text-sm text-haze">
            {t('volunteer.jobs', { count: volunteer.confirmedJobs })}
          </p>
        ) : null}
      </div>

      {canWork ? (
        <>
          <div className="rounded-group bg-fog p-4">
            <p className="flex items-center justify-between gap-3">
              <span className="font-semibold">{t('volunteer.duty')}</span>
              {volunteer.duty.onDuty && volunteer.duty.until ? (
                <StatusBadge tone="ok">
                  {t('volunteer.dutyOn', { time: formatTime(volunteer.duty.until) })}
                </StatusBadge>
              ) : (
                <StatusBadge tone="waiting">{t('volunteer.dutyOff')}</StatusBadge>
              )}
            </p>
            <p className="mt-2 text-sm text-haze">{t('volunteer.dutyNeedsLocation')}</p>
            <div className="mt-4">
              {volunteer.duty.onDuty ? (
                <Button
                  wide
                  disabled={update.isPending}
                  onClick={() => {
                    update.mutate(
                      { duty: { onDuty: false } },
                      {
                        onSuccess: () => {
                          toast(t('volunteer.dutyEnded'));
                        },
                      },
                    );
                  }}
                >
                  {t('volunteer.goOffDuty')}
                </Button>
              ) : (
                <Button
                  variant="lit"
                  wide
                  disabled={update.isPending || dutyFix.state === 'LOCATING'}
                  onClick={() => {
                    setWantsDuty(true);
                    dutyFix.start();
                  }}
                >
                  {dutyFix.state === 'LOCATING' ? t('location.locating') : t('volunteer.goOnDuty')}
                </Button>
              )}
            </div>
            {dutyFix.state === 'DENIED' ? (
              <div className="mt-3">
                <Notice tone="danger" icon={<WarningIcon />}>
                  {t('location.denied')}
                </Notice>
              </div>
            ) : null}
          </div>

          <form
            className="space-y-6"
            onSubmit={(event) => {
              event.preventDefault();
              update.mutate(
                { preferences: { travelKm, offersNow } },
                {
                  onSuccess: () => {
                    toast(t('volunteer.preferencesSaved'));
                  },
                },
              );
            }}
          >
            <div>
              <label htmlFor="travel-km" className="block font-semibold">
                {t('volunteer.travel')}
              </label>
              <div className="mt-2 flex items-center gap-4">
                <input
                  id="travel-km"
                  type="range"
                  min={TRAVEL_KM_MIN}
                  max={TRAVEL_KM_MAX}
                  value={travelKm}
                  onChange={(event) => {
                    setTravelKm(Number(event.target.value));
                  }}
                  className="h-12 flex-1 accent-frost"
                />
                <output htmlFor="travel-km" className="sign w-16 text-right text-xl">
                  {t('volunteer.travelValue', { km: travelKm })}
                </output>
              </div>
            </div>
            <CheckGroup
              label={t('volunteer.offersNow')}
              value={offersNow}
              onChange={setOffersNow}
              options={approval.jobTypes.map((job) => ({ value: job, label: t(`jobType.${job}`) }))}
            />
            <Button type="submit" disabled={update.isPending}>
              {t('volunteer.savePreferences')}
            </Button>
          </form>
        </>
      ) : null}

      {update.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(update.error))}
        </Notice>
      ) : null}
    </div>
  );
}

export function ProfilePage() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const location = useLocation();
  // Linked to #home or #volunteer from elsewhere: open Settings so the section is there.
  const [tab, setTab] = useState<'ACTIVITY' | 'SETTINGS'>(location.hash ? 'SETTINGS' : 'ACTIVITY');

  // Jump to #home or #volunteer when linked from Home.
  useEffect(() => {
    if (!me.data || !location.hash) return;
    setTab('SETTINGS');
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [me.data, location.hash]);

  return (
    <Screen tabs>
      {me.isPending ? (
        <Loading />
      ) : me.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(me.error))}
        </Notice>
      ) : (
        <>
          <ProfileHeader me={me.data} />
          <div className="mt-8 mb-6">
            <Tabs
              label={t('me.title')}
              value={tab}
              onChange={setTab}
              items={[
                { value: 'ACTIVITY', label: t('profile.activity') },
                { value: 'SETTINGS', label: t('profile.settings') },
              ]}
            />
          </div>
          {tab === 'ACTIVITY' ? (
            <ProfileActivity />
          ) : (
            <div className="max-w-2xl">
              {me.data.role !== 'MEMBER' ? (
                <div className="mb-2">
                  <Group title={t('home.manage')}>
                    <RowLink to="/manage/queue" icon={<ShieldIcon />} label={t('queue.title')} />
                    <RowLink
                      to="/manage/volunteers"
                      icon={<ShieldIcon />}
                      label={t('home.reviewVolunteers')}
                    />
                    <RowLink to="/missions" icon={<ShieldIcon />} label={t('me.manageMissions')} />
                    {me.data.role === 'ADMIN' ? (
                      <RowLink to="/admin" icon={<ShieldIcon />} label={t('home.managers')} />
                    ) : null}
                  </Group>
                </div>
              ) : null}
              <Group>
                <RowLink to="/incidents" icon={<HomeIcon />} label={t('incidents.title')} />
              </Group>
              <Section>
                <NameSection me={me.data} />
              </Section>
              <Section id="home" title={t('me.homeTitle')}>
                <HomeSection me={me.data} />
              </Section>
              <Section id="volunteer" title={t('home.volunteer')}>
                <VolunteerSection me={me.data} />
              </Section>
              <Section title={t('me.accountTitle')}>
                <p>{t('me.email', { email: me.data.email })}</p>
                <p className="mt-1 text-haze">{t(`me.role.${me.data.role}`)}</p>
                <Button
                  className="mt-4"
                  onClick={() => {
                    void endSession().then(async () => {
                      queryClient.clear();
                      await navigate('/sign-in', { replace: true });
                    });
                  }}
                >
                  {t('app.signOut')}
                </Button>
              </Section>
            </div>
          )}
        </>
      )}
    </Screen>
  );
}
