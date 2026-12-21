// Profile (21 Dec, at the humans' request): photo, full name, country, phone, email, the two
// addresses, verification with DigiLocker, and the person's reports (21 Dec: payments moved to
// Wallet; Sign out to the sidebar; Settings to their own page).
// Everything here is shown to this person only.
import { GENDERS, PhoneSchema, type Gender, type Me } from '@frostlink/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '../../components/ui/avatar.tsx';
import { Button } from '../../components/ui/button.tsx';
import { ChoiceGroup, TextArea, TextField } from '../../components/ui/fields.tsx';
import { CameraIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { api, errorKey } from '../../lib/api.ts';
import { confirmEmailChange, refreshSession, requestEmailChange } from '../../lib/auth.ts';
import {
  DEFAULT_COUNTRY,
  DIAL_CODES,
  countryOfPhone,
  toInternational,
} from '../../lib/dial-codes.ts';
import { useMyPhone } from '../../lib/money.ts';
import { uploadProfilePhoto } from '../../lib/photo-upload.ts';
import { keys, useMe, useUpdateMe } from '../../lib/queries.ts';
import { CountrySelect, PhoneField } from '../auth/phone-field.tsx';
import { ProfileActivity } from './profile-header.tsx';
import { VerificationSection } from './verification-section.tsx';

function ProfileTop({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = me.fullName ?? me.displayName ?? t('missions.someone');

  return (
    <header className="flex flex-wrap items-center gap-5">
      <div className="relative">
        {me.photoUrl ? (
          <img
            src={me.photoUrl}
            alt={t('profile.photoAlt')}
            className="size-24 rounded-full border-2 border-mist object-cover"
          />
        ) : (
          <Avatar name={name} size={96} />
        )}
        <label
          className="absolute -right-1 -bottom-1 grid size-10 cursor-pointer place-items-center rounded-full border-2 border-night bg-lamp text-night"
          title={t('profile.changePhoto')}
        >
          <CameraIcon size={18} />
          <span className="sr-only">{t('profile.changePhoto')}</span>
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setBusy(true);
              setError(null);
              uploadProfilePhoto(file)
                .then((photoKey) =>
                  update.mutateAsync({ photoKey }).then(() => {
                    toast(t('profile.photoSaved'));
                  }),
                )
                .catch(() => {
                  setError(t('profile.photoFailed'));
                })
                .finally(() => {
                  setBusy(false);
                });
            }}
          />
        </label>
      </div>
      <div className="min-w-0 flex-1">
        <h1 className="sign truncate text-2xl">{name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge tone={me.verified ? 'ok' : 'waiting'}>
            {me.verified ? t('profile.verified') : t('profile.unverified')}
          </StatusBadge>
          {me.role !== 'MEMBER' ? (
            <span className="rounded-full border border-mist px-2.5 py-0.5 text-sm font-semibold">
              {t(`me.role.${me.role}`)}
            </span>
          ) : null}
        </div>
        {busy ? <p className="mt-2 text-sm text-haze">{t('profile.photoUploading')}</p> : null}
        {error ? <p className="mt-2 text-sm text-ember">{error}</p> : null}
      </div>
    </header>
  );
}

function EmailChange({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    await api.put('/me/email', {}, crypto.randomUUID());
    await queryClient.invalidateQueries({ queryKey: keys.me });
    setEmail('');
    setCode('');
    setSentTo(null);
    toast(t('profile.emailChanged'));
  }

  function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    task()
      .catch((failure: unknown) => {
        const name = failure instanceof Error ? failure.name : '';
        setError(
          name === 'CodeMismatchException'
            ? t('signIn.errors.wrongCode')
            : name === 'AliasExistsException'
              ? t('profile.emailTaken')
              : t('profile.emailFailed'),
        );
      })
      .finally(() => {
        setBusy(false);
      });
  }

  if (sentTo) {
    return (
      <div className="space-y-3 rounded-group border border-mist p-4">
        <p>{t('profile.emailCodeSent', { email: sentTo })}</p>
        <TextField
          label={t('signIn.code6Label')}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, ''));
            setError(null);
          }}
          error={error ?? undefined}
        />
        <div className="flex flex-wrap gap-3">
          <Button
            variant="lit"
            disabled={busy || code.length !== 6}
            onClick={() => {
              run(async () => {
                await confirmEmailChange(code);
                await finish();
              });
            }}
          >
            {t('profile.confirmEmail')}
          </Button>
          <Button
            onClick={() => {
              setSentTo(null);
              setCode('');
            }}
          >
            {t('payment.cancel')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <TextField
        label={t('profile.email')}
        type="email"
        inputMode="email"
        autoComplete="off"
        placeholder={t('profile.emailPlaceholder')}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setError(null);
        }}
        error={error ?? undefined}
      />
      {email.trim() ? (
        <Button
          className="mt-3"
          disabled={busy}
          onClick={() => {
            const next = email.trim().toLowerCase();
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
              setError(t('signIn.errors.email'));
              return;
            }
            if (next === me.email) {
              setError(t('profile.emailSame'));
              return;
            }
            run(async () => {
              const result = await requestEmailChange(next);
              if (result === 'DONE') await finish();
              else setSentTo(next);
            });
          }}
        >
          {t('profile.changeEmail')}
        </Button>
      ) : null}
    </div>
  );
}

/** Split a saved +919876543210 into the country and the number the person types. */
function splitPhone(phone: string | null): { iso: string; national: string } {
  const iso = countryOfPhone(phone) ?? DEFAULT_COUNTRY;
  const dial = DIAL_CODES.find(([code]) => code === iso)?.[1] ?? '';
  return { iso, national: phone ? phone.replace(/^\+/, '').slice(dial.length) : '' };
}

function DetailsForm({ me }: { me: Me }) {
  const { t } = useTranslation();
  const toast = useToast();
  const update = useUpdateMe();
  const queryClient = useQueryClient();
  const phone = useMyPhone();
  const initialPhone = splitPhone(phone);
  const [fullName, setFullName] = useState(me.fullName ?? '');
  const [country, setCountry] = useState<string | null>(me.country ?? countryOfPhone(phone));
  const [phoneCountry, setPhoneCountry] = useState(initialPhone.iso);
  const [phoneNumber, setPhoneNumber] = useState(initialPhone.national);
  const [permanent, setPermanent] = useState(me.permanentAddress ?? '');
  const [current, setCurrent] = useState(me.currentAddress ?? '');
  const [gender, setGender] = useState<Gender | null>(me.gender);
  const [error, setError] = useState<{ field: 'name' | 'phone' | null; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function savePhone(): Promise<void> {
    const digits = phoneNumber.replace(/\D/g, '');
    if (!digits) return;
    const dial = DIAL_CODES.find(([code]) => code === phoneCountry)?.[1] ?? '91';
    const international = toInternational(dial, phoneNumber);
    if (international === phone) return;
    if (digits.length < 6 || !PhoneSchema.safeParse(international).success) {
      throw Object.assign(new Error('phone'), {
        field: 'phone',
        key: 'signIn.errors.phoneInvalid',
      });
    }
    await api.put('/me/phone', { phone: international }, crypto.randomUUID());
    await refreshSession();
    await queryClient.invalidateQueries({ queryKey: ['my-phone'] });
  }

  function onSave(event: SyntheticEvent) {
    event.preventDefault();
    if (fullName.trim().length < 2) {
      setError({ field: 'name', text: t('profile.nameTooShort') });
      return;
    }
    setSaving(true);
    setError(null);
    savePhone()
      .then(() =>
        update.mutateAsync({
          fullName: fullName.trim(),
          country,
          gender,
          permanentAddress: permanent.trim() || null,
          currentAddress: current.trim() || null,
        }),
      )
      .then(() => {
        toast(t('profile.saved'));
      })
      .catch((failure: unknown) => {
        const local = failure as { field?: 'phone'; key?: string };
        if (local.key) setError({ field: 'phone', text: t(local.key) });
        else setError({ field: null, text: t(errorKey(failure)) });
      })
      .finally(() => {
        setSaving(false);
      });
  }

  return (
    <form className="mt-8 space-y-4" onSubmit={onSave} noValidate>
      <h2 className="sign text-xl">{t('profile.detailsTitle')}</h2>
      <TextField
        label={t('profile.fullName')}
        placeholder={t('signIn.namePlaceholder')}
        value={fullName}
        maxLength={80}
        autoComplete="off"
        onChange={(event) => {
          setFullName(event.target.value);
          setError(null);
        }}
        error={error?.field === 'name' ? error.text : undefined}
      />
      <EmailChange me={me} />
      <ChoiceGroup
        label={t('profile.gender')}
        hint={t('profile.genderHint')}
        columns={2}
        options={GENDERS.map((value) => ({ value, label: t(`profile.genders.${value}`) }))}
        value={gender ?? undefined}
        onChange={setGender}
      />
      <CountrySelect
        label={t('profile.country')}
        placeholder={t('profile.countryPlaceholder')}
        value={country}
        onChange={setCountry}
      />
      <PhoneField
        label={t('profile.phone')}
        placeholder={t('signIn.phonePlaceholder')}
        country={phoneCountry}
        onCountry={setPhoneCountry}
        value={phoneNumber}
        onChange={(value) => {
          setPhoneNumber(value);
          setError(null);
        }}
        error={error?.field === 'phone' ? error.text : undefined}
      />
      <TextArea
        label={t('profile.permanentAddress')}
        placeholder={t('profile.addressPlaceholder')}
        value={permanent}
        maxLength={300}
        rows={2}
        onChange={(event) => {
          setPermanent(event.target.value);
        }}
      />
      <TextArea
        label={t('profile.currentAddress')}
        placeholder={t('profile.addressPlaceholder')}
        value={current}
        maxLength={300}
        rows={2}
        onChange={(event) => {
          setCurrent(event.target.value);
        }}
      />
      <p className="text-sm text-haze">{t('profile.privateNote')}</p>
      {error?.field === null ? <p className="text-sm text-ember">{error.text}</p> : null}
      <Button type="submit" variant="lit" disabled={saving}>
        {saving ? t('signIn.saving') : t('profile.save')}
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const { t } = useTranslation();
  const me = useMe();

  return (
    <Screen tabs>
      {me.isPending ? (
        <Loading />
      ) : me.error ? (
        <Notice tone="danger" icon={<WarningIcon />}>
          {t(errorKey(me.error))}
        </Notice>
      ) : (
        <div className="max-w-3xl">
          <ProfileTop me={me.data} />
          <VerificationSection me={me.data} />
          <DetailsForm me={me.data} />
          <section className="mt-10">
            <h2 className="sign mb-4 text-xl">{t('profile.reportsTitle')}</h2>
            <ProfileActivity />
          </section>
        </div>
      )}
    </Screen>
  );
}
