// Where DigiLocker sends the person back (21 Dec): /verify/digilocker?code=…&state=…
// (register this exact address on the DigiLocker Partner Portal). The code is handed to the
// server once, which finishes the verification.
import type { IdentityView } from '@frostlink/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { ButtonLink } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Loading, Notice, Screen } from '../../components/ui/screen.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { api, errorKey } from '../../lib/api.ts';
import { keys } from '../../lib/queries.ts';

export function DigiLockerReturnPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state) {
      setError(t(params.get('error') ? 'identity.cancelled' : 'identity.failed'));
      return;
    }
    api
      .post<IdentityView>('/me/identity/complete', { code, state })
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: keys.me });
        toast(t('identity.done'));
        await navigate('/me', { replace: true });
      })
      .catch((failure: unknown) => {
        setError(t(errorKey(failure)));
      });
  }, [params, navigate, toast, t, queryClient]);

  return (
    <Screen back="/me" title={t('identity.title')}>
      {error ? (
        <>
          <Notice tone="danger" icon={<WarningIcon />}>
            {error}
          </Notice>
          <ButtonLink to="/me" className="mt-4">
            {t('identity.backToProfile')}
          </ButtonLink>
        </>
      ) : (
        <Loading />
      )}
    </Screen>
  );
}
