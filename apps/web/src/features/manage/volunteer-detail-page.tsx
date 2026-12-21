// One volunteer: application, history, and the decision form (TRU-2, TRU-3, MAN-3).
import {
  ID_TYPES,
  JOB_TYPES,
  MEETING_MODES,
  VolunteerDecisionRequestSchema,
  type VolunteerDecisionAction,
  type VolunteerDecisionRequest,
  type VolunteerDetail,
} from '@frostlink/shared';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { Button } from '../../components/ui/button.tsx';
import { CheckGroup, ChoiceGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAreas, useDecideVolunteer, useMe, useVolunteer } from '../../lib/queries.ts';
import { formatDate } from '../../lib/time.ts';
import { LevelBadge } from '../volunteer/volunteer-status.tsx';
import { Portrait, levelOf } from './volunteers-page.tsx';

/** What the server accepts from each level (services/core/src/domain/volunteers.ts). */
function allowedActions(volunteer: VolunteerDetail): VolunteerDecisionAction[] {
  if (volunteer.suspended) return ['APPROVE'];
  if (volunteer.status === 'APPLICANT') return ['APPROVE', 'REJECT'];
  // 21 Dec: a manager chooses who delivers (only delivery partners get Orders).
  const delivery: VolunteerDecisionAction = volunteer.deliveryPartner
    ? 'REMOVE_DELIVERY_PARTNER'
    : 'MAKE_DELIVERY_PARTNER';
  if (volunteer.status === 'APPROVED') return [delivery, 'MAKE_TRUSTED', 'SUSPEND'];
  return [delivery, 'SUSPEND'];
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-sm text-haze">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

function DecisionForm({ volunteer }: { volunteer: VolunteerDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const me = useMe();
  const areas = useAreas();
  const decide = useDecideVolunteer(volunteer.userId);
  const actions = allowedActions(volunteer);
  const [action, setAction] = useState<VolunteerDecisionAction>(actions[0] ?? 'APPROVE');

  type ApproveFields = Extract<VolunteerDecisionRequest, { action: 'APPROVE' }>;
  const form = useForm<ApproveFields>({
    defaultValues: {
      action: 'APPROVE',
      meetingMode: 'IN_PERSON',
      idTypeChecked: 'COLLEGE_ID',
      reference: { name: '', relation: '' },
      areaIds: [volunteer.areaId],
      jobTypes: volunteer.helpOffered,
      reason: '',
    },
  });

  if (me.data?.userId === volunteer.userId) {
    return <Notice>{t('manage.ownApplication')}</Notice>;
  }

  const errors = form.formState.errors as Record<string, unknown>;
  const has = (path: string) =>
    path
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        errors,
      ) !== undefined;
  const fieldError = (path: string) =>
    has(path)
      ? t(`manage.errors.${path}`, { defaultValue: t('report.errors.generic') })
      : undefined;

  const myAreas = (areas.data?.items ?? []).filter(
    (area) => me.data?.role === 'ADMIN' || me.data?.managerOf.includes(area.areaId),
  );

  // The request depends on the action: validate exactly what will be sent (shared schema, rule 8).
  const submit = form.handleSubmit((values) => {
    form.clearErrors();
    const candidate = action === 'APPROVE' ? values : { action, reason: values.reason };
    const parsed = VolunteerDecisionRequestSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        form.setError(issue.path.join('.') as keyof ApproveFields, { message: issue.message });
      }
      return;
    }
    decide.mutate(parsed.data, {
      onSuccess: () => {
        toast(t(`manage.actionDone.${action}`));
        form.reset();
      },
    });
  });

  return (
    <form className="space-y-7" onSubmit={(event) => void submit(event)} noValidate>
      <ChoiceGroup
        label={t('manage.decide')}
        columns={2}
        value={action}
        onChange={setAction}
        options={actions.map((value) => ({ value, label: t(`manage.action.${value}`) }))}
      />

      {action === 'APPROVE' ? (
        <>
          <Controller
            control={form.control}
            name="meetingMode"
            render={({ field }) => (
              <ChoiceGroup
                label={t('manage.meetingMode')}
                columns={2}
                value={field.value}
                onChange={field.onChange}
                options={MEETING_MODES.map((value) => ({
                  value,
                  label: t(`manage.meeting.${value}`),
                }))}
              />
            )}
          />
          <Controller
            control={form.control}
            name="idTypeChecked"
            render={({ field }) => (
              <ChoiceGroup
                label={t('manage.idType')}
                hint={t('manage.idTypeHint')}
                columns={2}
                value={field.value}
                onChange={field.onChange}
                options={ID_TYPES.map((value) => ({ value, label: t(`manage.id.${value}`) }))}
              />
            )}
          />
          <fieldset className="space-y-4">
            <legend className="font-semibold">{t('manage.reference')}</legend>
            <TextField
              label={t('manage.referenceName')}
              {...form.register('reference.name')}
              error={fieldError('reference.name')}
            />
            <TextField
              label={t('manage.referenceRelation')}
              {...form.register('reference.relation')}
              error={fieldError('reference.relation')}
            />
          </fieldset>
          <Controller
            control={form.control}
            name="areaIds"
            render={({ field }) => (
              <CheckGroup
                label={t('manage.areas')}
                value={field.value}
                onChange={field.onChange}
                options={myAreas.map((area) => ({ value: area.areaId, label: area.name }))}
                error={fieldError('areaIds')}
              />
            )}
          />
          <Controller
            control={form.control}
            name="jobTypes"
            render={({ field }) => (
              <CheckGroup
                label={t('manage.jobTypes')}
                value={field.value}
                onChange={field.onChange}
                options={JOB_TYPES.map((job) => ({ value: job, label: t(`jobType.${job}`) }))}
                error={fieldError('jobTypes')}
              />
            )}
          />
        </>
      ) : null}

      <TextArea
        label={t('manage.reason')}
        hint={t('manage.reasonHint')}
        rows={3}
        {...form.register('reason')}
        error={fieldError('reason')}
      />

      {decide.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(decide.error))}
        </Notice>
      ) : null}

      <Button
        type="submit"
        variant={action === 'SUSPEND' || action === 'REJECT' ? 'danger' : 'lit'}
        wide
        disabled={decide.isPending}
      >
        {t('manage.confirm', {
          action: t(`manage.action.${action}`),
          name: volunteer.displayName,
        })}
      </Button>
    </form>
  );
}

export function VolunteerDetailPage() {
  const { t } = useTranslation();
  const { userId = '' } = useParams();
  const volunteer = useVolunteer(userId);
  const areas = useAreas();
  const areaName = (areaId: string) =>
    areas.data?.items.find((area) => area.areaId === areaId)?.name ?? areaId;

  return (
    <Screen back="/manage/volunteers" title={t('manage.detailTitle')}>
      {volunteer.isPending ? (
        <Loading />
      ) : volunteer.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(volunteer.error))}
        </Notice>
      ) : (
        <>
          <div className="flex items-center gap-4">
            <Portrait name={volunteer.data.displayName} url={volunteer.data.photoUrl} size="lg" />
            <div className="min-w-0">
              <p className="sign text-xl">{volunteer.data.fullName}</p>
              <p className="text-haze">{volunteer.data.displayName}</p>
              <div className="mt-2">
                <LevelBadge level={levelOf(volunteer.data)} />
              </div>
            </div>
          </div>

          <dl className="mt-6 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
            <Fact label={t('manage.organisation')}>{volunteer.data.organisation}</Fact>
            <Fact label={t('manage.area')}>{areaName(volunteer.data.areaId)}</Fact>
            <Fact label={t('manage.deliveryPartner')}>
              {volunteer.data.deliveryPartner ? t('manage.deliveryYes') : t('manage.deliveryNo')}
            </Fact>
            <Fact label={t('manage.offers')}>
              {volunteer.data.helpOffered.map((job) => t(`jobType.${job}`)).join(', ')}
            </Fact>
            <Fact label={t('manage.applied')}>{formatDate(volunteer.data.submittedAt)}</Fact>
            <Fact label={t('manage.helpsDoneLabel')}>{volunteer.data.confirmedJobs}</Fact>
          </dl>

          {volunteer.data.approvals.length + volunteer.data.decisions.length > 0 ? (
            <section className="mt-8">
              <h2 className="sign text-lg">{t('manage.history')}</h2>
              <ol className="mt-3 space-y-3 border-l-2 border-mist pl-4">
                {volunteer.data.decisions.map((decision) => (
                  <li key={decision.at}>
                    <p className="font-semibold">
                      {t('manage.decisionBy', {
                        action: t(`manage.actionDone.${decision.action}`),
                        name: decision.by.displayName,
                        date: formatDate(decision.at),
                      })}
                    </p>
                    <p className="text-haze">{decision.reason}</p>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          <section className="mt-10 border-t border-mist/70 pt-8">
            <DecisionForm volunteer={volunteer.data} />
          </section>
        </>
      )}
    </Screen>
  );
}
