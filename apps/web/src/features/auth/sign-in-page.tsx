// Sign-in (OTP-1…OTP-5): email → 8-digit code (Cognito's passwordless email codes are 8 digits). Same screens and words whether or not the
// account exists (OTP-5). Resend waits 60 s (OTP-3).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { Button, TextButton } from '../../components/ui/button.tsx';
import { FieldError, TextField } from '../../components/ui/fields.tsx';
import {
  confirmCode,
  isTestAccount,
  sendCode,
  signInErrorKey,
  signInWithPassword,
} from '../../lib/auth.ts';
import { sessionKey } from '../../lib/session.ts';
import { MarkIntro } from './mark-intro.tsx';
import { Snowfall } from './snowfall.tsx';

const RESEND_SECONDS = 60;
const CODE_LENGTH = 8;
const EmailSchema = z.email();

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

/** One real input (so paste and one-time-code autofill work) drawn as eight boxes. */
function CodeInput({
  value,
  onChange,
  invalid,
  describedBy,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  return (
    <div className="group relative">
      <input
        ref={input}
        aria-label={t('signIn.codeLabel')}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        value={value}
        onChange={(event) => {
          onChange(event.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH));
        }}
        className="absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <div className="grid grid-cols-8 gap-1.5" aria-hidden="true">
        {Array.from({ length: CODE_LENGTH }, (_, index) => {
          const digit = value[index];
          const active = index === Math.min(value.length, CODE_LENGTH - 1);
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
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const countdown = useCountdown();

  const from = (location.state as { from?: string } | null)?.from ?? '/';

  async function requestCode() {
    setBusy(true);
    setError(null);
    try {
      await sendCode(email.trim());
      setCode('');
      setStep('code');
      countdown.restart();
    } catch (failure) {
      setError(t(`signIn.errors.${signInErrorKey(failure)}`));
    } finally {
      setBusy(false);
    }
  }

  async function onEmail(event: SyntheticEvent) {
    event.preventDefault();
    if (!EmailSchema.safeParse(email.trim()).success) {
      setError(t('signIn.errors.email'));
      return;
    }
    if (isTestAccount(email)) {
      setPassword('');
      setError(null);
      setStep('password');
      return;
    }
    await requestCode();
  }

  async function onPassword(event: SyntheticEvent) {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      if (await signInWithPassword(email, password)) {
        await queryClient.invalidateQueries({ queryKey: sessionKey });
        await navigate(from, { replace: true });
      } else {
        setError(t('signIn.errors.generic'));
      }
    } catch (failure) {
      const name = failure instanceof Error ? failure.name : '';
      setError(
        t(
          name === 'NotAuthorizedException'
            ? 'signIn.errors.wrongPassword'
            : `signIn.errors.${signInErrorKey(failure)}`,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function onCode(event: SyntheticEvent) {
    event.preventDefault();
    if (code.length !== CODE_LENGTH) return;
    setBusy(true);
    setError(null);
    try {
      if (await confirmCode(code)) {
        await queryClient.invalidateQueries({ queryKey: sessionKey });
        await navigate(from, { replace: true });
      } else {
        setError(t('signIn.errors.generic'));
      }
    } catch (failure) {
      setError(t(`signIn.errors.${signInErrorKey(failure)}`));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-dvh flex-col">
      <Snowfall />
      <main className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pt-[max(2.5rem,env(safe-area-inset-top))] pb-10">
        <div className="flex flex-col items-center text-center">
          <MarkIntro size={76} />
          <span className="sign intro-rise mt-3 text-2xl [animation-delay:200ms]">
            {t('app.name')}
          </span>
          <p className="intro-rise mt-2 text-lg text-haze [animation-delay:320ms]">
            {t('app.tagline')}
          </p>
        </div>

        <div className="intro-rise [animation-delay:440ms]">
          {step === 'email' ? (
            <form className="mt-8 space-y-6" onSubmit={(event) => void onEmail(event)} noValidate>
              <TextField
                label={t('signIn.emailLabel')}
                hint={t('signIn.emailHint')}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError(null);
                }}
                error={error ?? undefined}
              />
              <Button type="submit" variant="lit" wide disabled={busy}>
                {busy ? t('signIn.sending') : t('signIn.sendCode')}
              </Button>
            </form>
          ) : step === 'password' ? (
            <form
              className="mt-8 space-y-6"
              onSubmit={(event) => void onPassword(event)}
              noValidate
            >
              <div>
                <h1 className="sign text-xl">{t('signIn.passwordTitle')}</h1>
                <p className="mt-2 text-haze">
                  {t('signIn.passwordHint', { email: email.trim() })}
                </p>
              </div>
              <TextField
                label={t('signIn.passwordLabel')}
                type="password"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError(null);
                }}
                error={error ?? undefined}
              />
              <Button type="submit" variant="lit" wide disabled={busy || !password}>
                {busy ? t('signIn.verifying') : t('signIn.signInWithPassword')}
              </Button>
              <TextButton
                onClick={() => {
                  setStep('email');
                  setError(null);
                }}
              >
                {t('signIn.changeEmail')}
              </TextButton>
            </form>
          ) : (
            <form className="mt-8" onSubmit={(event) => void onCode(event)} noValidate>
              <h1 className="sign text-xl">{t('signIn.codeTitle')}</h1>
              <p className="mt-2 text-haze">{t('signIn.codeSentTo', { email: email.trim() })}</p>
              <div className="mt-6">
                <CodeInput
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
                className="mt-6"
                disabled={busy || code.length !== CODE_LENGTH}
              >
                {busy ? t('signIn.verifying') : t('signIn.verify')}
              </Button>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <TextButton
                  disabled={countdown.seconds > 0 || busy}
                  onClick={() => void requestCode()}
                  aria-live="polite"
                >
                  {countdown.seconds > 0
                    ? t('signIn.resendIn', { seconds: countdown.seconds })
                    : t('signIn.resend')}
                </TextButton>
                <TextButton
                  onClick={() => {
                    setStep('email');
                    setError(null);
                  }}
                >
                  {t('signIn.changeEmail')}
                </TextButton>
              </div>
            </form>
          )}
        </div>

        <p className="mt-12 text-center text-sm text-haze">{t('app.notEmergency')}</p>
      </main>
    </div>
  );
}
