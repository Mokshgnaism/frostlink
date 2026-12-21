// Host a mission (MIS-1): managers in their own area, the admin anywhere. Opened from a request
// (MRQ-3), it starts with that request's type and links back to it when created.
import {
  CreateMissionRequestSchema,
  MAX_MISSION_ROLES,
  MISSION_TYPES,
  MISSION_UNITS,
  type MissionType,
} from '@frostlink/shared';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { ChoiceGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { CheckIcon, CrosshairIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useCreateMission, useMissionAsks } from '../../lib/mission-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { istToIso } from '../../lib/time.ts';
import { useLocationFix } from '../../lib/use-location-fix.ts';

interface RoleDraft {
  name: string;
  places: string;
}

const isMissionType = (value: string | null): value is MissionType =>
  MISSION_TYPES.some((type) => type === value);

export function HostMissionPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const me = useMe();
  const current = useCurrentArea();
  const asks = useMissionAsks(current.areaId);
  const create = useCreateMission();

  const requestId = params.get('request') ?? undefined;
  const typeParam = params.get('type');
  const request = asks.data?.items.find((ask) => ask.requestId === requestId);

  const [type, setType] = useState<MissionType | undefined>(
    isMissionType(typeParam) ? typeParam : undefined,
  );
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('17:00');
  const [placeName, setPlaceName] = useState('');
  // Optional map point of the venue, so Home can show "1.2 km away" (rounded on the server).
  const venueFix = useLocationFix();
  const venuePoint = venueFix.state === 'FIXED' ? venueFix.fix?.point : undefined;
  const { state: venueState, stop: stopVenueFix } = venueFix;
  useEffect(() => {
    if (venueState === 'FIXED') stopVenueFix();
  }, [venueState, stopVenueFix]);
  const [notes, setNotes] = useState('');
  const [roles, setRoles] = useState<RoleDraft[]>([{ name: '', places: '2' }]);
  const [showErrors, setShowErrors] = useState(false);

  const managesHere =
    me.data?.role === 'ADMIN' ||
    (current.areaId !== null && (me.data?.managerOf.includes(current.areaId) ?? false));

  const candidate = {
    areaId: current.areaId ?? '',
    type,
    title,
    goal: goal === '' ? undefined : Number(goal),
    startsAt: istToIso(date, time),
    placeName,
    ...(venuePoint ? { point: venuePoint } : {}),
    roles: roles.map((role) => ({ name: role.name, places: Number(role.places) })),
    notes,
    ...(requestId ? { requestId } : {}),
  };
  const parsed = CreateMissionRequestSchema.safeParse(candidate);
  const issues = useMemo(() => {
    const map = new Map<string, true>();
    if (!parsed.success)
      for (const issue of parsed.error.issues) map.set(issue.path.map(String).join('.'), true);
    return map;
  }, [parsed]);
  const errorFor = (key: string) =>
    showErrors && [...issues.keys()].some((path) => path === key || path.startsWith(`${key}.`))
      ? t(`host.errors.${key}`)
      : undefined;

  const submit = () => {
    if (!parsed.success) {
      setShowErrors(true);
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: (mission) => {
        toast(t('host.created'));
        void navigate(`/missions/${mission.missionId}`, { replace: true });
      },
    });
  };

  return (
    <Screen
      back="/missions"
      title={t('missions.host')}
      dock={
        <Button variant="lit" wide disabled={create.isPending || !managesHere} onClick={submit}>
          {create.isPending ? t('host.creating') : t('missions.host')}
        </Button>
      }
    >
      {!managesHere ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t('host.notManager', { area: current.area?.name ?? '' })}
        </Notice>
      ) : (
        <p className="-mt-3 mb-6 text-haze">
          {t('host.intro', { area: current.area?.name ?? '' })}
        </p>
      )}

      {request ? (
        <figure className="mb-6 border-l-4 border-mist pl-3.5">
          <figcaption className="text-sm text-haze">
            {t('host.fromRequest', {
              name: request.asker.displayName || t('missions.someone'),
              count: request.supporters,
            })}
          </figcaption>
          <blockquote className="mt-1 text-lg">{request.idea}</blockquote>
        </figure>
      ) : null}

      <div className="space-y-6">
        <ChoiceGroup
          label={t('host.type')}
          columns={2}
          options={MISSION_TYPES.map((value) => ({ value, label: t(`missionType.${value}`) }))}
          value={type}
          onChange={setType}
          error={errorFor('type')}
        />
        <TextField
          label={t('host.title')}
          hint={t('host.titleHint')}
          value={title}
          maxLength={80}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
          error={errorFor('title')}
        />
        <TextField
          label={t('host.goal', {
            unit: type ? t(`missionUnit.${MISSION_UNITS[type]}`, { count: 2 }) : t('host.goalUnit'),
          })}
          type="number"
          inputMode="numeric"
          min={1}
          value={goal}
          onChange={(event) => {
            setGoal(event.target.value);
          }}
          error={errorFor('goal')}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label={t('host.date')}
            type="date"
            value={date}
            onChange={(event) => {
              setDate(event.target.value);
            }}
            error={errorFor('startsAt')}
          />
          <TextField
            label={t('host.time')}
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
            }}
          />
        </div>
        <TextField
          label={t('host.place')}
          hint={t('host.placeHint')}
          value={placeName}
          maxLength={120}
          onChange={(event) => {
            setPlaceName(event.target.value);
          }}
          error={errorFor('placeName')}
        />
        <div>
          {venuePoint ? (
            <p className="flex items-center gap-2 text-sm">
              <CheckIcon size={18} className="text-ice" />
              {t('host.venueAdded')}
            </p>
          ) : (
            <Button
              type="button"
              disabled={venueFix.state === 'LOCATING'}
              onClick={() => {
                venueFix.start();
              }}
            >
              <CrosshairIcon size={20} />
              {venueFix.state === 'LOCATING' ? t('home.locating') : t('host.venueUseHere')}
            </Button>
          )}
          <p className="mt-1.5 text-sm text-haze">{t('host.venueHint')}</p>
        </div>

        <fieldset>
          <legend className="font-semibold">{t('host.roles')}</legend>
          <p className="mt-0.5 text-sm text-haze">{t('host.rolesHint')}</p>
          <div className="mt-3 space-y-3">
            {roles.map((role, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="flex-1">
                  <TextField
                    label={t('host.roleName', { n: index + 1 })}
                    placeholder={t('host.rolePlaceholder')}
                    value={role.name}
                    maxLength={40}
                    onChange={(event) => {
                      setRoles(
                        roles.map((item, at) =>
                          at === index ? { ...item, name: event.target.value } : item,
                        ),
                      );
                    }}
                  />
                </div>
                <div className="w-24">
                  <TextField
                    label={t('host.places')}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={role.places}
                    onChange={(event) => {
                      setRoles(
                        roles.map((item, at) =>
                          at === index ? { ...item, places: event.target.value } : item,
                        ),
                      );
                    }}
                  />
                </div>
                {roles.length > 1 ? (
                  <TextButton
                    aria-label={t('host.removeRole', { n: index + 1 })}
                    onClick={() => {
                      setRoles(roles.filter((_, at) => at !== index));
                    }}
                  >
                    {t('host.remove')}
                  </TextButton>
                ) : null}
              </div>
            ))}
          </div>
          {errorFor('roles') ? (
            <p className="mt-2 text-sm text-ember">{errorFor('roles')}</p>
          ) : null}
          {roles.length < MAX_MISSION_ROLES ? (
            <TextButton
              className="mt-2"
              onClick={() => {
                setRoles([...roles, { name: '', places: '2' }]);
              }}
            >
              {t('host.addRole')}
            </TextButton>
          ) : null}
        </fieldset>

        <TextArea
          label={t('host.notes')}
          hint={t('host.notesHint')}
          value={notes}
          maxLength={500}
          onChange={(event) => {
            setNotes(event.target.value);
          }}
        />
        {create.isError ? (
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(create.error))}
          </Notice>
        ) : null}
      </div>
    </Screen>
  );
}
