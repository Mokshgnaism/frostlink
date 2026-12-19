// A mission's page (MIS-2, MIS-3, MIS-4, MIS-7). The Warm Street is the hero: one window per
// share of the goal, lit only by what the host confirmed. Below it, the roles you can take, the
// pledge you can make, and everyone's pledges. When it finishes, the page becomes the result.
import {
  MAX_PLEDGE_QUANTITY,
  PledgeRequestSchema,
  type MissionDetail,
  type Pledge,
} from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { MissionSign } from '../../components/mission-sign.tsx';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/fields.tsx';
import { CheckIcon, ClockIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { WarmStreet } from '../../components/warm-street.tsx';
import { errorKey } from '../../lib/api.ts';
import {
  useConfirmPledge,
  useFinishMission,
  useJoinMission,
  useLeaveMission,
  useMission,
  usePledge,
} from '../../lib/mission-queries.ts';
import { formatDate, formatWhen } from '../../lib/time.ts';
import { useProgressLabel } from './mission-item.tsx';

function ActionError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-ember">
      {t(errorKey(error))}
    </p>
  );
}

function Roles({ mission }: { mission: MissionDetail }) {
  const { t } = useTranslation();
  const join = useJoinMission(mission.missionId);
  const leave = useLeaveMission(mission.missionId);
  const started = Date.parse(mission.startsAt) <= Date.now();
  const changeable = mission.state === 'OPEN' && !started;

  return (
    <section className="mt-9">
      <h2 className="sign text-xl">{t('mission.roles')}</h2>
      <p className="mt-1 text-sm text-haze">
        {changeable ? t('mission.rolesHint') : t('mission.rolesFixed')}
      </p>
      <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
        {mission.roles.map((role) => {
          const mine = mission.myRoleId === role.roleId;
          const full = role.taken >= role.places;
          const names = mission.members
            .filter((member) => member.roleId === role.roleId)
            .map((member) => member.person.displayName || t('missions.someone'));
          return (
            <li key={role.roleId} className="flex items-center gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{role.name}</p>
                <p className="text-sm text-haze">
                  {t('mission.placesTaken', { taken: role.taken, places: role.places })}
                  {names.length > 0 ? `: ${names.join(', ')}` : ''}
                </p>
              </div>
              {mine ? (
                <div className="flex items-center gap-3">
                  <StatusBadge tone="ok">{t('mission.you')}</StatusBadge>
                  {changeable ? (
                    <TextButton
                      disabled={leave.isPending}
                      onClick={() => {
                        leave.mutate(undefined);
                      }}
                    >
                      {t('mission.leave')}
                    </TextButton>
                  ) : null}
                </div>
              ) : full ? (
                <StatusBadge tone="stopped">{t('mission.full')}</StatusBadge>
              ) : changeable && mission.myRoleId === null ? (
                <Button
                  disabled={join.isPending}
                  onClick={() => {
                    join.mutate(role.roleId);
                  }}
                >
                  {t('mission.join')}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ActionError error={join.error ?? leave.error} />
    </section>
  );
}

function PledgeRow({ mission, pledge }: { mission: MissionDetail; pledge: Pledge }) {
  const { t } = useTranslation();
  const confirm = useConfirmPledge(mission.missionId);
  const [quantity, setQuantity] = useState(String(pledge.quantity));
  const unit = t(`missionUnit.${mission.unit}`, { count: pledge.quantity });
  const confirmable = mission.canManage && mission.state === 'OPEN' && pledge.state === 'PLEDGED';

  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p>
            <span className="font-semibold">
              {pledge.person.displayName || t('missions.someone')}
            </span>{' '}
            {t('mission.pledgedAmount', { quantity: pledge.quantity, unit })}
          </p>
          {pledge.note ? <p className="text-sm text-haze">{pledge.note}</p> : null}
        </div>
        {pledge.state === 'CONFIRMED' ? (
          <StatusBadge tone="ok">
            {t('mission.confirmedAmount', { quantity: pledge.confirmedQuantity ?? 0 })}
          </StatusBadge>
        ) : (
          <StatusBadge tone="waiting">{t('mission.waiting')}</StatusBadge>
        )}
      </div>
      {confirmable ? (
        <form
          className="mt-3 flex items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            confirm.mutate({ pledgeId: pledge.pledgeId, quantity: Number(quantity) });
          }}
        >
          <div className="w-28">
            <TextField
              label={t('mission.arrived')}
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_PLEDGE_QUANTITY}
              value={quantity}
              onChange={(event) => {
                setQuantity(event.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={confirm.isPending || quantity === ''}>
            <CheckIcon size={18} />
            {t('mission.confirm')}
          </Button>
        </form>
      ) : null}
      <ActionError error={confirm.error} />
    </li>
  );
}

function PledgeForm({ mission }: { mission: MissionDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const pledge = usePledge(mission.missionId);
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const parsed = PledgeRequestSchema.safeParse({ quantity: Number(quantity), note });

  return (
    <form
      className="mt-3 space-y-4 rounded-group bg-fog p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed.success) return;
        pledge.mutate(parsed.data, {
          onSuccess: () => {
            setQuantity('1');
            setNote('');
            toast(t('mission.pledged'));
          },
        });
      }}
    >
      <TextField
        label={t('mission.pledgeQuantity', {
          unit: t(`missionUnit.${mission.unit}`, { count: 2 }),
        })}
        type="number"
        inputMode="numeric"
        min={1}
        max={MAX_PLEDGE_QUANTITY}
        value={quantity}
        onChange={(event) => {
          setQuantity(event.target.value);
        }}
        error={!parsed.success && quantity !== '' ? t('mission.pledgeInvalid') : undefined}
      />
      <TextField
        label={t('mission.pledgeNote')}
        hint={t('mission.pledgeNoteHint')}
        maxLength={140}
        value={note}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <Button type="submit" variant="lit" wide disabled={!parsed.success || pledge.isPending}>
        {t('mission.pledge')}
      </Button>
      <ActionError error={pledge.error} />
    </form>
  );
}

function Result({ mission }: { mission: MissionDetail }) {
  const { t } = useTranslation();
  const people = [
    ...new Map(
      [
        ...mission.members.map((member) => member.person),
        ...mission.pledges.filter((p) => p.state === 'CONFIRMED').map((p) => p.person),
      ].map((person) => [person.userId, person.displayName || t('missions.someone')]),
    ).values(),
  ];
  return (
    <section className="mt-8 rounded-group bg-fog p-5">
      <p className="flex items-center gap-2 font-semibold text-ice">
        <CheckIcon size={20} />
        {t('mission.finishedOn', { date: formatDate(mission.finishedAt ?? mission.startsAt) })}
      </p>
      <p className="sign mt-2 text-2xl">
        {t('mission.resultTotal', {
          confirmed: mission.confirmed,
          unit: t(`missionUnit.${mission.unit}`, { count: mission.confirmed }),
        })}
      </p>
      <p className="mt-1 text-haze">{t('mission.resultPeople', { count: people.length })}</p>
      {people.length > 0 ? <p className="mt-3">{people.join(', ')}</p> : null}
    </section>
  );
}

function HostTools({ mission }: { mission: MissionDetail }) {
  const { t } = useTranslation();
  const finish = useFinishMission(mission.missionId);
  const [asking, setAsking] = useState(false);
  if (!mission.canManage || mission.state !== 'OPEN') return null;
  return (
    <section className="mt-9 border-t border-mist/70 pt-6">
      <h2 className="sign text-xl">{t('mission.hostTools')}</h2>
      <p className="mt-1 text-sm text-haze">{t('mission.hostToolsHint')}</p>
      {asking ? (
        <div className="mt-3 rounded-group bg-fog p-4">
          <p>{t('mission.finishConfirm')}</p>
          <div className="mt-3 flex gap-3">
            <Button
              variant="danger"
              disabled={finish.isPending}
              onClick={() => {
                finish.mutate(undefined);
              }}
            >
              {t('mission.finish')}
            </Button>
            <TextButton
              onClick={() => {
                setAsking(false);
              }}
            >
              {t('app.cancel')}
            </TextButton>
          </div>
        </div>
      ) : (
        <TextButton
          className="mt-2"
          onClick={() => {
            setAsking(true);
          }}
        >
          {t('mission.finish')}
        </TextButton>
      )}
      <ActionError error={finish.error} />
    </section>
  );
}

export function MissionPage() {
  const { t } = useTranslation();
  const { missionId = '' } = useParams();
  const query = useMission(missionId);
  const progress = useProgressLabel();
  const mission = query.data;

  if (query.isPending) {
    return (
      <Screen back="/missions">
        <Loading />
      </Screen>
    );
  }
  if (!mission) {
    return (
      <Screen back="/missions" title={t('mission.missing')}>
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(query.error))}
        </Notice>
      </Screen>
    );
  }

  const finished = mission.state === 'FINISHED';
  const waiting = mission.pledges.filter((pledge) => pledge.state === 'PLEDGED');
  const confirmedPledges = mission.pledges.filter((pledge) => pledge.state === 'CONFIRMED');

  return (
    <Screen back="/missions">
      <div className="flex items-start gap-3.5">
        <MissionSign type={mission.type} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-haze">{t(`missionType.${mission.type}`)}</p>
          <h1 className="sign text-2xl leading-tight">{mission.title}</h1>
        </div>
      </div>

      <figure className="-mx-4 mt-6">
        <WarmStreet
          seed={mission.missionId}
          goal={mission.goal}
          confirmed={mission.confirmed}
          label={progress(mission)}
        />
        <figcaption className="px-4 pt-3">
          <p className="sign text-xl">{progress(mission)}</p>
          <p className="text-sm text-haze">
            {mission.confirmed >= mission.goal
              ? t('mission.streetLit')
              : t('mission.pledgedTotal', {
                  pledged: mission.pledged,
                  unit: t(`missionUnit.${mission.unit}`, { count: mission.pledged }),
                })}
          </p>
        </figcaption>
      </figure>

      {finished ? <Result mission={mission} /> : null}

      <dl className="mt-7 space-y-3">
        <div className="flex gap-3">
          <dt className="sr-only">{t('mission.when')}</dt>
          <ClockIcon className="mt-0.5 shrink-0 text-haze" />
          <dd>{formatWhen(mission.startsAt)}</dd>
        </div>
        <div>
          <dt className="text-sm text-haze">{t('mission.where')}</dt>
          <dd>{mission.placeName}</dd>
        </div>
        <div>
          <dt className="text-sm text-haze">{t('mission.host')}</dt>
          <dd>{mission.host.displayName || t('missions.someone')}</dd>
        </div>
        {mission.notes ? (
          <div>
            <dt className="text-sm text-haze">{t('mission.notes')}</dt>
            <dd className="whitespace-pre-line">{mission.notes}</dd>
          </div>
        ) : null}
      </dl>

      <Roles mission={mission} />

      <section className="mt-9">
        <h2 className="sign text-xl">{t('mission.pledges')}</h2>
        {!finished ? <p className="mt-1 text-sm text-haze">{t('mission.pledgesHint')}</p> : null}
        {!finished ? <PledgeForm mission={mission} /> : null}
        {mission.pledges.length > 0 ? (
          <ul className="mt-4 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
            {[...waiting, ...confirmedPledges].map((pledge) => (
              <PledgeRow key={pledge.pledgeId} mission={mission} pledge={pledge} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-haze">
            {finished ? t('mission.noPledgesFinished') : t('mission.noPledges')}
          </p>
        )}
      </section>

      <HostTools mission={mission} />
    </Screen>
  );
}
