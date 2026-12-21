// Admin: areas and their managers; appoint and remove managers (MAN-4, MAN-3).
import {
  MIN_MANAGERS_PER_AREA,
  ManagerChangeRequestSchema,
  type ManagerSummary,
} from '@frostlink/shared';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { CheckGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAreas, useChangeManager, useManagers } from '../../lib/queries.ts';
import { formatDate } from '../../lib/time.ts';

/** Field errors from the shared schema, as en.json text. */
function useSchemaErrors() {
  const { t } = useTranslation();
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  return {
    errorFor: (key: string) =>
      errors.has(key)
        ? t(`admin.errors.${key}`, { defaultValue: t('report.errors.generic') })
        : undefined,
    validate: (candidate: unknown) => {
      const parsed = ManagerChangeRequestSchema.safeParse(candidate);
      const next = new Map<string, string>();
      if (!parsed.success) {
        for (const issue of parsed.error.issues) next.set(issue.path.join('.'), issue.message);
      }
      setErrors(next);
      return parsed.success ? parsed.data : null;
    },
  };
}

/** The API warns with X-Warning when an area drops below 2 managers (p1 doc §3.8). */
function useAreaWarning() {
  const { t } = useTranslation();
  const [warning, setWarning] = useState(false);
  return {
    read: (headers: Headers) => {
      setWarning(Boolean(headers.get('x-warning')));
    },
    notice: warning ? (
      <Notice tone="danger" icon={<WarningIcon />}>
        {t('admin.warning')}
      </Notice>
    ) : null,
  };
}

function ManagerRow({
  manager,
  onWarning,
}: {
  manager: ManagerSummary;
  onWarning: (headers: Headers) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const change = useChangeManager();
  const schema = useSchemaErrors();
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const name = manager.displayName ?? manager.email;

  return (
    <li className="px-4 py-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="truncate text-sm text-haze">{manager.email}</p>
          {manager.isAdmin ? (
            <p className="mt-1 inline-block rounded-full border border-mist px-2.5 py-0.5 text-sm font-semibold">
              {t('admin.adminAllAreas')}
            </p>
          ) : null}
          <p className="mt-1 text-sm">{manager.group}</p>
          <p className="text-sm text-haze">
            {manager.appointedBy.displayName
              ? t('admin.appointedBy', {
                  name: manager.appointedBy.displayName,
                  date: formatDate(manager.appointedAt),
                })
              : t('admin.appointedOn', { date: formatDate(manager.appointedAt) })}
          </p>
        </div>
        {!removing && !manager.isAdmin ? (
          <TextButton
            onClick={() => {
              setRemoving(true);
            }}
          >
            {t('admin.remove')}
          </TextButton>
        ) : null}
      </div>
      {removing ? (
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const request = schema.validate({ action: 'REMOVE', userId: manager.userId, reason });
            if (!request) return;
            change.mutate(request, {
              onSuccess: (result) => {
                onWarning(result.headers);
                toast(t('admin.removed'));
              },
            });
          }}
          noValidate
        >
          <TextArea
            label={t('manage.reason')}
            hint={t('manage.reasonHint')}
            rows={2}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
            }}
            error={schema.errorFor('reason')}
          />
          {change.error ? (
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(change.error))}
            </Notice>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="danger" disabled={change.isPending}>
              {t('admin.removeConfirm', { name })}
            </Button>
            <TextButton
              onClick={() => {
                setRemoving(false);
              }}
            >
              {t('app.back')}
            </TextButton>
          </div>
        </form>
      ) : null}
    </li>
  );
}

function AppointForm({ onWarning }: { onWarning: (headers: Headers) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const areas = useAreas();
  const change = useChangeManager();
  const schema = useSchemaErrors();
  const [email, setEmail] = useState('');
  const [group, setGroup] = useState('');
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');

  function onSubmit(event: SyntheticEvent) {
    event.preventDefault();
    const request = schema.validate({
      action: 'APPOINT',
      email: email.trim(),
      group: group.trim(),
      areaIds,
      reason,
    });
    if (!request) return;
    change.mutate(request, {
      onSuccess: (result) => {
        onWarning(result.headers);
        toast(t('admin.appointed'));
        setEmail('');
        setReason('');
      },
    });
  }

  return (
    <form className="space-y-6" onSubmit={onSubmit} noValidate>
      <TextField
        label={t('admin.appointEmail')}
        hint={t('admin.appointEmailHint')}
        type="email"
        inputMode="email"
        autoCapitalize="none"
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
        error={schema.errorFor('email')}
      />
      <TextField
        label={t('admin.group')}
        hint={t('admin.groupHint')}
        value={group}
        onChange={(event) => {
          setGroup(event.target.value);
        }}
        error={schema.errorFor('group')}
      />
      <CheckGroup
        label={t('manage.areas')}
        value={areaIds}
        onChange={setAreaIds}
        options={(areas.data?.items ?? []).map((area) => ({
          value: area.areaId,
          label: area.name,
        }))}
        error={schema.errorFor('areaIds')}
      />
      <TextArea
        label={t('manage.reason')}
        hint={t('manage.reasonHint')}
        rows={2}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        error={schema.errorFor('reason')}
      />
      {change.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(change.error))}
        </Notice>
      ) : null}
      <Button type="submit" variant="lit" wide disabled={change.isPending}>
        {t('admin.appointSubmit')}
      </Button>
    </form>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  const areas = useAreas();
  const managers = useManagers();
  const warning = useAreaWarning();

  return (
    <Screen back="/" title={t('admin.title')} wide>
      <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
        <div>
          {warning.notice ? <div className="mb-6">{warning.notice}</div> : null}

          <h2 className="sign text-lg">{t('admin.areas')}</h2>
          {areas.isPending || managers.isPending ? (
            <Loading />
          ) : (
            <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
              {(areas.data?.items ?? []).map((area) => {
                // The admin covers every area but doesn't count toward its two managers.
                const count = (managers.data?.items ?? []).filter(
                  (manager) => !manager.isAdmin && manager.areaIds.includes(area.areaId),
                ).length;
                return (
                  <li key={area.areaId} className="px-4 py-4">
                    <p className="font-semibold">{area.name}</p>
                    <p className="text-sm text-haze">
                      {t('admin.areaRadius', { km: (area.radiusM / 1000).toFixed(1) })}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-2">
                      {count < MIN_MANAGERS_PER_AREA ? (
                        <StatusBadge tone="danger">{t('admin.fewManagers')}</StatusBadge>
                      ) : (
                        <StatusBadge tone="ok">{t('admin.managersInArea', { count })}</StatusBadge>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="sign mt-10 text-lg">{t('admin.managers')}</h2>
          {managers.error ? (
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(managers.error))}
            </Notice>
          ) : managers.data ? (
            <ul className="mt-3 divide-y divide-mist/70 overflow-hidden rounded-group bg-fog">
              {managers.data.items.map((manager) => (
                <ManagerRow key={manager.userId} manager={manager} onWarning={warning.read} />
              ))}
            </ul>
          ) : null}
        </div>

        <section>
          <h2 className="sign text-lg">{t('admin.appoint')}</h2>
          <div className="mt-4">
            <AppointForm onWarning={warning.read} />
          </div>
        </section>
      </div>
    </Screen>
  );
}
