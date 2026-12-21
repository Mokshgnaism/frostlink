// Sign-in (OTP-1…OTP-5, revised 21 Dec at the humans' request):
// - Create account: name, email, password twice, then the 6-digit code Cognito emails.
// - Log in: email and password. "Forgot password" resets it with a 6-digit code.
// - "Email me a one-time code" keeps the original 8-digit code sign-in for existing accounts.
// Resend waits 60 s (OTP-3). The snow and the mark building itself are the page's one moment.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { LOGIN_CODE_DIGITS, PasswordSchema, PhoneSchema } from '@frostlink/shared';
import { z } from 'zod';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { FieldError, TextField } from '../../components/ui/fields.tsx';
import { Tabs } from '../../components/ui/tabs.tsx';
import { api, errorKey } from '../../lib/api.ts';
import {
  confirmAccount,
  createAccount,
  logIn,
  resendAccountCode,
  sendLoginCode,
  confirmLoginCode,
  normalisePhone,
  signInErrorKey,
} from '../../lib/auth.ts';
import { sessionKey } from '../../lib/session.ts';
import { DEFAULT_COUNTRY, DIAL_CODES, toInternational } from '../../lib/dial-codes.ts';
import { MarkIntro } from './mark-intro.tsx';
import { PhoneField } from './phone-field.tsx';
import { Snowfall } from './snowfall.tsx';
import { BrandName } from '../../components/ui/brand-name.tsx';
import { ArrowRightIcon, InfoIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { WINTER } from '../../theme.ts';

const RESEND_SECONDS = 60;
const EmailSchema = z.email();
type Mode = 'login' | 'signup' | 'verify' | 'forgot' | 'forgotCode' | 'choose' | 'newPassword';

/** FrostLink's own sign-in code (custom Cognito challenge, 21 Dec). */
const LOGIN_CODE_LENGTH = LOGIN_CODE_DIGITS;

function useCountdown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return;
    const id = window.setTimeout(() => {
      setSeconds((value) => value - 1);
    }, 1000);
    return () => {
      window.clearTimeout(id);
    };
  }, [seconds]);
  return {
    seconds,
    restart: () => {
      setSeconds(RESEND_SECONDS);
    },
  };
}

/** One real input (so paste and one-time-code autofill work) drawn as one box per digit. */
function CodeInput({
  length,
  label,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  length: number;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  describedBy?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <div className="group relative">
      <input
        ref={input}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={length}
        value={value}
        onChange={(event) => {
          onChange(event.target.value.replace(/\D/g, '').slice(0, length));
        }}
        className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${String(length)}, minmax(0, 1fr))` }}
        aria-hidden="true"
      >
        {Array.from({ length }, (_, index) => {
          const digit = value[index];
          const active = index === Math.min(value.length, length - 1);
          return (
            <div
              key={index}
              className={`sign grid h-14 place-items-center rounded-lg border-2 bg-night text-xl ${
                invalid
                  ? 'border-ember'
                  : active
                    ? 'border-mist group-focus-within:border-lamp'
                    : digit
                      ? 'border-haze'
                      : 'border-mist'
              }`}
            >
              {digit ?? ''}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const countdown = useCountdown();

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Browsers fill saved emails and passwords into empty forms on load. The fields stay
  // read-only until the person first focuses one, so nothing is filled in for them.
  const [unlocked, setUnlocked] = useState(false);
  const unlock = () => {
    setUnlocked(true);
  };

  const from = (location.state as { from?: string } | null)?.from ?? '/';
  const cleanEmail = email.trim();

  function go(next: Mode) {
    setMode(next);
    setError(null);
    setField(null);
    setNotice(null);
    setCode('');
  }

  function fail(key: string, onField: string | null = null) {
    setError(t(key));
    setField(onField);
  }

  function failWith(failure: unknown, wrongPasswordOnDenied = false) {
    const denied = failure instanceof Error && failure.name === 'NotAuthorizedException';
    const key = denied && wrongPasswordOnDenied ? 'wrongPassword' : signInErrorKey(failure);
    // A wrong email, phone or password on Log in: one message under the Log in button, naming
    // what they typed (email or phone) but never which part was wrong (OTP-5).
    if (key === 'wrongPassword' && mode === 'login') {
      fail(
        cleanEmail.includes('@') ? 'signIn.errors.wrongPassword' : 'signIn.errors.wrongPhoneLogin',
        'credentials',
      );
      return;
    }
    fail(`signIn.errors.${key}`);
  }

  /** Signed in: refresh the session, save a new account's name, then go where they were going. */
  async function finish(newName?: string) {
    await queryClient.invalidateQueries({ queryKey: sessionKey });
    if (newName) {
      await api
        .put(
          '/me',
          // The full name stays private; the first word is the name others see.
          { fullName: newName, displayName: (newName.split(/\s+/)[0] ?? newName).slice(0, 40) },
          crypto.randomUUID(),
        )
        .catch(() => undefined);
    }
    await navigate(from, { replace: true });
  }

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setField(null);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  }

  function checkEmail(): boolean {
    if (EmailSchema.safeParse(cleanEmail).success) return true;
    fail('signIn.errors.email', 'email');
    return false;
  }

  /** Log-in and Forgot password take an email or a phone number in the same box. */
  function checkIdentifier(): boolean {
    if (EmailSchema.safeParse(cleanEmail).success || normalisePhone(cleanEmail)) return true;
    // Any valid email works (no college-only rule); on Log in the message sits under the button.
    fail('signIn.errors.identifier', mode === 'login' ? 'credentials' : null);
    return false;
  }

  /** The sign-up number: the chosen country's code plus the number typed. */
  function checkPhone(): string | null {
    const dial = DIAL_CODES.find(([iso]) => iso === country)?.[1] ?? '91';
    const international = toInternational(dial, phone);
    const valid =
      phone.replace(/\D/g, '').length >= 6 && PhoneSchema.safeParse(international).success;
    if (!valid) fail('signIn.errors.phoneInvalid', 'phone');
    return valid ? international : null;
  }

  function checkNewPassword(): boolean {
    if (!PasswordSchema.safeParse(password).success) {
      fail('signIn.errors.weakPassword', 'password');
      return false;
    }
    if (password !== password2) {
      fail('signIn.errors.mismatch', 'password2');
      return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ handlers

  function onLogin(event: SyntheticEvent) {
    event.preventDefault();
    if (!checkIdentifier()) return;
    if (!password) {
      fail('signIn.errors.passwordMissing', 'password');
      return;
    }
    void run(async () => {
      try {
        const result = await logIn(cleanEmail, password);
        if (result === 'DONE') {
          await finish();
          return;
        }
        // Not verified yet: the code goes to the email, so we need the email here.
        if (!cleanEmail.includes('@')) {
          fail('signIn.errors.verifyWithEmail');
          return;
        }
        await resendAccountCode(cleanEmail).catch(() => undefined);
        countdown.restart();
        go('verify');
        setNotice(t('signIn.verifyFirst'));
      } catch (failure) {
        failWith(failure, true);
      }
    });
  }

  function onSignup(event: SyntheticEvent) {
    event.preventDefault();
    if (name.trim().length < 1) {
      fail('signIn.errors.nameMissing', 'name');
      return;
    }
    if (!checkEmail()) return;
    const normalisedPhone = checkPhone();
    if (!normalisedPhone || !checkNewPassword()) return;
    void run(async () => {
      try {
        await createAccount(cleanEmail, normalisedPhone, password);
        countdown.restart();
        go('verify');
      } catch (failure) {
        failWith(failure);
      }
    });
  }

  function onVerify(event: SyntheticEvent) {
    event.preventDefault();
    if (code.length !== 6) return;
    void run(async () => {
      try {
        await confirmAccount(cleanEmail, code);
      } catch (failure) {
        setCode('');
        failWith(failure);
        return;
      }
      try {
        if ((await logIn(cleanEmail, password)) === 'DONE') {
          await finish(name.trim() || undefined);
          return;
        }
      } catch {
        // Fall through: the email is verified, so a normal log-in will work.
      }
      go('login');
      setNotice(t('signIn.verifiedLogIn'));
    });
  }

  // Forgot password: email → OTP (signs them in) → "update your password now or later?"
  function onForgot(event: SyntheticEvent) {
    event.preventDefault();
    if (!checkIdentifier()) return;
    void run(async () => {
      try {
        await sendLoginCode(cleanEmail);
        countdown.restart();
        go('forgotCode');
      } catch (failure) {
        failWith(failure);
      }
    });
  }

  function onForgotCode(event: SyntheticEvent) {
    event.preventDefault();
    if (code.length !== LOGIN_CODE_LENGTH) return;
    void run(async () => {
      try {
        if ((await confirmLoginCode(code)) === 'DONE') {
          setPassword('');
          setPassword2('');
          go('choose');
        } else {
          setCode('');
          fail('signIn.errors.wrongCodeTryAgain');
        }
      } catch (failure) {
        setCode('');
        failWith(failure);
      }
    });
  }

  function onNewPassword(event: SyntheticEvent) {
    event.preventDefault();
    if (!checkNewPassword()) return;
    void run(async () => {
      try {
        await api.put('/me/password', { password }, crypto.randomUUID());
        await finish();
      } catch (failure) {
        fail(errorKey(failure));
      }
    });
  }

  // ------------------------------------------------------------------ pieces

  const errorFor = (key: string) => (field === key && error ? error : undefined);
  const formError = error && field === null ? error : null;

  const identifierMode = mode === 'login' || mode === 'forgot';
  const emailField = (
    <TextField
      label={identifierMode ? t('signIn.identifierLabel') : t('signIn.emailLabel')}
      type={identifierMode ? 'text' : 'email'}
      inputMode={identifierMode ? 'text' : 'email'}
      autoComplete="off"
      name="fl-account"
      readOnly={!unlocked}
      onFocus={unlock}
      autoCapitalize="none"
      spellCheck={false}
      value={email}
      onChange={(event) => {
        setEmail(event.target.value);
        setError(null);
      }}
      error={errorFor('email')}
    />
  );

  const newPasswordFields = (
    <>
      <TextField
        label={mode === 'newPassword' ? t('signIn.newPasswordLabel') : t('signIn.passwordLabel')}
        hint={t('signIn.passwordHint')}
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setError(null);
        }}
        error={errorFor('password')}
      />
      <TextField
        label={t('signIn.password2Label')}
        type="password"
        autoComplete="new-password"
        value={password2}
        onChange={(event) => {
          setPassword2(event.target.value);
          setError(null);
        }}
        error={errorFor('password2')}
      />
    </>
  );

  const resendButton = (onResend: () => Promise<void>) => (
    <TextButton
      disabled={countdown.seconds > 0 || busy}
      onClick={() => {
        void run(async () => {
          try {
            await onResend();
            countdown.restart();
          } catch (failure) {
            failWith(failure);
          }
        });
      }}
      aria-live="polite"
    >
      {countdown.seconds > 0
        ? t('signIn.resendIn', { seconds: countdown.seconds })
        : t('signIn.resend')}
    </TextButton>
  );

  const formErrorBlock = formError ? (
    <p role="alert" className="text-sm font-semibold text-ember">
      {formError}
    </p>
  ) : null;

  const noticeBlock = notice ? (
    <p role="status" className="rounded-field bg-fog px-3 py-2 text-sm">
      {notice}
    </p>
  ) : null;

  return (
    <div className="scene-bright relative flex min-h-dvh flex-col">
      <Snowfall />
      <main
        className={`relative mx-auto flex w-full flex-1 flex-col justify-center px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-8 ${WINTER ? 'max-w-lg' : 'max-w-md'}`}
      >
        <div className={WINTER ? 'panel signin-card intro-rise' : ''}>
          <div className="flex flex-col items-center text-center">
            <MarkIntro size={WINTER ? 46 : 76} />
            <BrandName
              className={`intro-rise mt-2 [animation-delay:200ms] ${WINTER ? 'text-[2.1rem] leading-tight' : 'text-2xl'}`}
            />
            <p
              className={`intro-rise mt-2 text-haze [animation-delay:320ms] ${WINTER ? 'text-base' : 'text-lg'}`}
            >
              {t('app.tagline')}
            </p>
          </div>

          <div className="intro-rise mt-5 [animation-delay:440ms]">
            {mode === 'login' || mode === 'signup' ? (
              <div className="mb-4">
                <Tabs
                  label={t('signIn.title')}
                  value={mode}
                  onChange={go}
                  stretch
                  items={[
                    { value: 'login', label: t('signIn.logInTab') },
                    { value: 'signup', label: t('signIn.signUpTab') },
                  ]}
                />
              </div>
            ) : null}

            {mode === 'login' ? (
              <form className="space-y-4" onSubmit={onLogin} noValidate>
                {noticeBlock}
                {emailField}
                <TextField
                  label={t('signIn.passwordLabel')}
                  type="password"
                  autoComplete="new-password"
                  name="fl-secret"
                  readOnly={!unlocked}
                  onFocus={unlock}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    setError(null);
                  }}
                  error={errorFor('password')}
                />
                {formErrorBlock}
                <Button type="submit" variant="lit" wide disabled={busy}>
                  {busy ? t('signIn.loggingIn') : t('signIn.logIn')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                {field === 'credentials' && error ? (
                  <p
                    role="alert"
                    className="flex items-center gap-2 text-sm font-semibold text-ember"
                  >
                    <WarningIcon size={18} />
                    {error}
                  </p>
                ) : null}
                <TextButton
                  onClick={() => {
                    go('forgot');
                  }}
                >
                  {t('signIn.forgot')}
                </TextButton>
              </form>
            ) : null}

            {mode === 'signup' ? (
              <form className="space-y-4" onSubmit={onSignup} noValidate>
                <TextField
                  label={t('signIn.nameLabel')}
                  placeholder={t('signIn.namePlaceholder')}
                  autoComplete="off"
                  maxLength={40}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                  }}
                  error={errorFor('name')}
                />
                {emailField}
                <PhoneField
                  label={t('signIn.phoneLabel')}
                  placeholder={t('signIn.phonePlaceholder')}
                  country={country}
                  onCountry={setCountry}
                  value={phone}
                  onChange={(value) => {
                    setPhone(value);
                    setError(null);
                  }}
                  error={errorFor('phone')}
                />
                {newPasswordFields}
                {formErrorBlock}
                <Button type="submit" variant="lit" wide disabled={busy}>
                  {busy ? t('signIn.creating') : t('signIn.createAccount')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
              </form>
            ) : null}

            {mode === 'verify' ? (
              <form className="space-y-4" onSubmit={onVerify} noValidate>
                <div>
                  <h1 className="sign text-xl">{t('signIn.verifyTitle')}</h1>
                  <p className="mt-2 text-haze">
                    {t('signIn.verifySentTo', { email: cleanEmail })}
                  </p>
                </div>
                {noticeBlock}
                <div>
                  <CodeInput
                    length={6}
                    label={t('signIn.code6Label')}
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      setError(null);
                    }}
                    invalid={Boolean(error)}
                    {...(error ? { describedBy: 'code-error' } : {})}
                  />
                  <FieldError id="code-error" message={error ?? undefined} />
                </div>
                <Button type="submit" variant="lit" wide disabled={busy || code.length !== 6}>
                  {busy ? t('signIn.verifying') : t('signIn.verifyEmail')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                <div className="flex flex-wrap justify-between gap-2">
                  {resendButton(() => resendAccountCode(cleanEmail))}
                  <TextButton
                    onClick={() => {
                      go('signup');
                    }}
                  >
                    {t('signIn.changeEmail')}
                  </TextButton>
                </div>
              </form>
            ) : null}

            {mode === 'forgot' ? (
              <form className="space-y-4" onSubmit={onForgot} noValidate>
                <div>
                  <h1 className="sign text-xl">{t('signIn.forgotTitle')}</h1>
                  <p className="mt-2 text-haze">{t('signIn.forgotBody')}</p>
                </div>
                {emailField}
                {formErrorBlock}
                <Button type="submit" variant="lit" wide disabled={busy}>
                  {busy ? t('signIn.sending') : t('signIn.sendOtp')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                <TextButton
                  onClick={() => {
                    go('login');
                  }}
                >
                  {t('signIn.backToLogIn')}
                </TextButton>
              </form>
            ) : null}

            {mode === 'forgotCode' ? (
              <form className="space-y-4" onSubmit={onForgotCode} noValidate>
                <div>
                  <h1 className="sign text-xl">{t('signIn.codeTitle')}</h1>
                  <p className="mt-2 text-haze">{t('signIn.codeSentToAccount')}</p>
                </div>
                <div>
                  <CodeInput
                    length={LOGIN_CODE_LENGTH}
                    label={t('signIn.code6Label')}
                    value={code}
                    onChange={(value) => {
                      setCode(value);
                      setError(null);
                    }}
                    invalid={Boolean(error)}
                    {...(error ? { describedBy: 'code-error' } : {})}
                  />
                  <FieldError id="code-error" message={error ?? undefined} />
                </div>
                <Button
                  type="submit"
                  variant="lit"
                  wide
                  disabled={busy || code.length !== LOGIN_CODE_LENGTH}
                >
                  {busy ? t('signIn.verifying') : t('signIn.verifyOtp')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                <div className="flex flex-wrap justify-between gap-2">
                  {resendButton(() => sendLoginCode(cleanEmail))}
                  <TextButton
                    onClick={() => {
                      go('forgot');
                    }}
                  >
                    {t('signIn.changeEmail')}
                  </TextButton>
                </div>
              </form>
            ) : null}

            {mode === 'choose' ? (
              <div className="space-y-4">
                <div>
                  <h1 className="sign text-xl">{t('signIn.chooseTitle')}</h1>
                  <p className="mt-2 text-haze">{t('signIn.chooseBody')}</p>
                </div>
                <Button
                  variant="lit"
                  wide
                  onClick={() => {
                    go('newPassword');
                  }}
                >
                  {t('signIn.updateNow')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                <Button
                  wide
                  disabled={busy}
                  onClick={() => {
                    void run(() => finish());
                  }}
                >
                  {t('signIn.updateLater')}
                </Button>
              </div>
            ) : null}

            {mode === 'newPassword' ? (
              <form className="space-y-4" onSubmit={onNewPassword} noValidate>
                <div>
                  <h1 className="sign text-xl">{t('signIn.newPasswordTitle')}</h1>
                </div>
                {newPasswordFields}
                {formErrorBlock}
                <Button type="submit" variant="lit" wide disabled={busy}>
                  {busy ? t('signIn.saving') : t('signIn.savePasswordContinue')}
                  {WINTER ? <ArrowRightIcon size={20} /> : null}
                </Button>
                <TextButton
                  disabled={busy}
                  onClick={() => {
                    void run(() => finish());
                  }}
                >
                  {t('signIn.updateLater')}
                </TextButton>
              </form>
            ) : null}
          </div>

          {WINTER ? (
            <p className="mt-5 flex items-center justify-center gap-2 border-t border-mist pt-4 text-center text-sm text-haze">
              <InfoIcon size={18} className="shrink-0" />
              {t('app.notEmergency')}
            </p>
          ) : (
            <p className="mt-12 text-center text-sm text-haze">{t('app.notEmergency')}</p>
          )}
        </div>
      </main>
    </div>
  );
}
