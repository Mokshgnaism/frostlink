// Volunteer application, step 1 of approval (TRU-1, requirements "How a volunteer is approved").
import { zodResolver } from '@hookform/resolvers/zod';
import {
  JOB_TYPES,
  PHOTO_MAX_BYTES,
  SAFETY_RULES_VERSION,
  VolunteerApplicationRequestSchema,
  type PhotoLink,
} from '@frostlink/shared';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import type { z } from 'zod';
import { Button } from '../../components/ui/button.tsx';
import {
  CheckGroup,
  ChoiceGroup,
  ConfirmBox,
  FieldError,
  TextField,
} from '../../components/ui/fields.tsx';
import { CameraIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { api, errorKey } from '../../lib/api.ts';
import { useApplyAsVolunteer, useAreas, useMe } from '../../lib/queries.ts';

const FormSchema = VolunteerApplicationRequestSchema.omit({
  photoKey: true,
  safetyRulesVersion: true,
});
type FormInput = z.input<typeof FormSchema>;
type FormOutput = z.output<typeof FormSchema>;

const PHOTO_EDGE_PX = 900;

/** Shrinks the photo on the phone and re-encodes it as JPEG, so uploads are small and EXIF-free. */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_EDGE_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode the photo'));
      },
      'image/jpeg',
      0.85,
    );
  });
}

async function uploadProfilePhoto(photo: Blob): Promise<string> {
  const { body: link } = await api.post<PhotoLink>('/photo-links', { kind: 'PROFILE' });
  const form = new FormData();
  for (const [name, value] of Object.entries(link.fields)) form.append(name, value);
  form.append('file', photo);
  const response = await fetch(link.url, { method: 'POST', body: form });
  if (!response.ok) throw new Error(`Photo upload failed with ${String(response.status)}`);
  return link.key;
}

export function ApplyPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMe();
  const areas = useAreas();
  const apply = useApplyAsVolunteer();
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const form = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      fullName: '',
      displayName: me.data?.displayName ?? '',
      organisation: '',
      areaId: '',
      helpOffered: [],
    },
  });

  useEffect(() => {
    const only = areas.data?.items[0];
    if (areas.data?.items.length === 1 && only) form.setValue('areaId', only.areaId);
  }, [areas.data, form]);

  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo.preview);
    },
    [photo],
  );

  const errors = form.formState.errors;
  const message = (key: keyof FormInput) =>
    errors[key]
      ? t(`apply.errors.${key}`, { defaultValue: t('report.errors.generic') })
      : undefined;

  const submit = form.handleSubmit(async (values) => {
    if (!photo) {
      setPhotoError(t('apply.errors.photo'));
      return;
    }
    setSending(true);
    setSendError(null);
    try {
      const photoKey = await uploadProfilePhoto(photo.blob);
      await apply.mutateAsync({ ...values, photoKey, safetyRulesVersion: SAFETY_RULES_VERSION });
      toast(t('apply.submitted'));
      await navigate('/settings#volunteer');
    } catch (error) {
      setSendError(t(errorKey(error)));
    } finally {
      setSending(false);
    }
  });

  if (me.data?.volunteer) {
    return (
      <Screen back="/" title={t('apply.title')}>
        <Notice>{t('errors.ALREADY_APPLIED')}</Notice>
      </Screen>
    );
  }

  return (
    <Screen
      back="/"
      title={t('apply.title')}
      dock={
        <Button variant="lit" wide disabled={sending} onClick={() => void submit()}>
          {sending ? t('report.sending') : t('apply.submit')}
        </Button>
      }
    >
      <p className="text-haze">{t('apply.intro')}</p>

      {areas.isPending ? (
        <Loading />
      ) : (
        <form className="mt-8 space-y-7" onSubmit={(event) => void submit(event)} noValidate>
          <TextField
            label={t('apply.fullName')}
            hint={t('apply.fullNameHint')}
            autoComplete="name"
            {...form.register('fullName')}
            error={message('fullName')}
          />
          <TextField
            label={t('apply.displayName')}
            hint={t('apply.displayNameHint')}
            autoComplete="given-name"
            {...form.register('displayName')}
            error={message('displayName')}
          />

          <div>
            <p className="font-semibold">{t('apply.photo')}</p>
            <p className="mt-0.5 text-sm text-haze">{t('apply.photoHint')}</p>
            <div className="mt-3 flex items-center gap-4">
              {photo ? (
                <img
                  src={photo.preview}
                  alt=""
                  className="size-20 rounded-field object-cover ring-2 ring-mist"
                />
              ) : (
                <span className="grid size-20 place-items-center rounded-field bg-fog text-haze">
                  <CameraIcon size={28} />
                </span>
              )}
              <label className="inline-flex min-h-12 cursor-pointer items-center rounded-field bg-mist/60 px-5 font-semibold hover:bg-mist has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-lamp">
                {photo ? t('apply.photoChange') : t('apply.photoTake')}
                <input
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void toJpeg(file)
                      .then((blob) => {
                        if (blob.size > PHOTO_MAX_BYTES.PROFILE) {
                          setPhotoError(t('apply.errors.photoSize'));
                          return;
                        }
                        setPhoto({ blob, preview: URL.createObjectURL(blob) });
                        setPhotoError(null);
                      })
                      .catch(() => {
                        setPhotoError(t('apply.errors.photo'));
                      });
                  }}
                />
              </label>
            </div>
            <FieldError id="photo-error" message={photoError ?? undefined} />
          </div>

          <TextField
            label={t('apply.organisation')}
            autoComplete="organization"
            {...form.register('organisation')}
            error={message('organisation')}
          />

          <Controller
            control={form.control}
            name="areaId"
            render={({ field }) => (
              <ChoiceGroup
                label={t('apply.area')}
                columns={2}
                value={field.value || undefined}
                onChange={field.onChange}
                options={(areas.data?.items ?? []).map((area) => ({
                  value: area.areaId,
                  label: area.name,
                }))}
                error={message('areaId')}
              />
            )}
          />

          <Controller
            control={form.control}
            name="helpOffered"
            render={({ field }) => (
              <CheckGroup
                label={t('apply.helpOffered')}
                value={field.value}
                onChange={field.onChange}
                options={JOB_TYPES.map((job) => ({ value: job, label: t(`jobType.${job}`) }))}
                error={message('helpOffered')}
              />
            )}
          />

          <Controller
            control={form.control}
            name="ageConfirmed18Plus"
            render={({ field }) => (
              <ConfirmBox
                label={t('apply.age')}
                checked={(field.value as boolean | undefined) === true}
                onChange={(checked) => {
                  field.onChange(checked ? true : undefined);
                }}
                error={message('ageConfirmed18Plus')}
              />
            )}
          />

          <div className="rounded-group bg-fog p-4">
            <h2 className="sign text-lg">{t('apply.rulesTitle')}</h2>
            <ul className="mt-3 space-y-2">
              {(t('apply.rules', { returnObjects: true }) as string[]).map((rule) => (
                <li key={rule} className="flex gap-3">
                  <WarningIcon size={20} className="mt-0.5 shrink-0 text-haze" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4">
              <Controller
                control={form.control}
                name="safetyRulesAccepted"
                render={({ field }) => (
                  <ConfirmBox
                    label={t('apply.rulesAccept')}
                    checked={(field.value as boolean | undefined) === true}
                    onChange={(checked) => {
                      field.onChange(checked ? true : undefined);
                    }}
                    error={message('safetyRulesAccepted')}
                  />
                )}
              />
            </div>
          </div>

          {sendError ? (
            <Notice tone="danger" icon={<WarningIcon />}>
              {sendError}
            </Notice>
          ) : null}
        </form>
      )}
    </Screen>
  );
}
