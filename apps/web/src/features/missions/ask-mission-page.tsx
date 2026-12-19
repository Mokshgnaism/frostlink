// Ask for a mission (MRQ-1): anyone can put an idea to the area's managers. Neighbours add
// "I'd join", and the managers host it or explain why not (MRQ-2, MRQ-3).
import {
  CreateMissionAskSchema,
  MISSION_IDEA_MAX,
  MISSION_IDEA_MIN,
  MISSION_TYPES,
  type MissionType,
} from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '../../components/ui/button.tsx';
import { ChoiceGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { useAskForMission } from '../../lib/mission-queries.ts';
import { istToIso } from '../../lib/time.ts';

export function AskMissionPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const current = useCurrentArea();
  const ask = useAskForMission();
  const [type, setType] = useState<MissionType | undefined>();
  const [idea, setIdea] = useState('');
  const [wantedBy, setWantedBy] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  const parsed = CreateMissionAskSchema.safeParse({
    areaId: current.areaId ?? '',
    type,
    idea,
    ...(wantedBy ? { wantedBy: istToIso(wantedBy, '18:00') } : {}),
  });
  const failed = (field: string) =>
    showErrors && !parsed.success && parsed.error.issues.some((issue) => issue.path[0] === field);

  const submit = () => {
    if (!parsed.success) {
      setShowErrors(true);
      return;
    }
    ask.mutate(parsed.data, {
      onSuccess: () => {
        toast(t('asks.sent', { area: current.area?.name ?? '' }));
        void navigate('/missions', { replace: true });
      },
    });
  };

  return (
    <Screen
      back="/missions"
      title={t('asks.askCta')}
      dock={
        <Button variant="lit" wide disabled={ask.isPending} onClick={submit}>
          {ask.isPending ? t('asks.sending') : t('asks.send')}
        </Button>
      }
    >
      <p className="-mt-3 mb-6 text-haze">{t('asks.intro', { area: current.area?.name ?? '' })}</p>
      <div className="space-y-6">
        <ChoiceGroup
          label={t('asks.type')}
          columns={2}
          options={MISSION_TYPES.map((value) => ({ value, label: t(`missionType.${value}`) }))}
          value={type}
          onChange={setType}
          error={failed('type') ? t('asks.errors.type') : undefined}
        />
        <TextArea
          label={t('asks.idea')}
          hint={t('asks.ideaHint')}
          value={idea}
          maxLength={MISSION_IDEA_MAX}
          onChange={(event) => {
            setIdea(event.target.value);
          }}
          error={failed('idea') ? t('asks.errors.idea', { min: MISSION_IDEA_MIN }) : undefined}
          footer={t('asks.ideaCount', { count: idea.trim().length, max: MISSION_IDEA_MAX })}
        />
        <TextField
          label={t('asks.wantedByLabel')}
          hint={t('asks.wantedByHint')}
          type="date"
          value={wantedBy}
          onChange={(event) => {
            setWantedBy(event.target.value);
          }}
        />
        {ask.isError ? (
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(ask.error))}
          </Notice>
        ) : null}
      </div>
    </Screen>
  );
}
