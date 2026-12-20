// Verify the account with a government ID through DigiLocker (21 Dec). The person signs in on
// DigiLocker's own site and agrees to share; FrostLink then sees which IDs they hold (Aadhaar,
// PAN, driving licence) but never keeps an ID number.
import type { IdentityStart, Me } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { CheckIcon, ShieldIcon } from '../../components/ui/icons.tsx';
import { api, errorKey } from '../../lib/api.ts';
import { formatDate } from '../../lib/time.ts';

export function VerificationSection({ me }: { me: Me }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const identity = me.identity;

  if (identity.verified) {
    return (
      <section className="mt-6 flex gap-3 rounded-group border border-ice/50 p-4">
        <CheckIcon className="mt-0.5 shrink-0 text-ice" />
        <div>
          <p className="font-semibold">{t('identity.verifiedTitle')}</p>
          <p className="mt-0.5 text-sm text-haze">
            {t('identity.verifiedBody', {
              documents: identity.documents.map((kind) => t(`identity.kind.${kind}`)).join(', '),
              date: identity.verifiedAt ? formatDate(identity.verifiedAt) : '',
            })}
          </p>
          {identity.name ? (
            <p className="mt-0.5 text-sm text-haze">
              {t('identity.nameOnRecord', { name: identity.name })}
            </p>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section className="mt-6 rounded-group border border-mist p-4">
      <div className="flex gap-3">
        <ShieldIcon className="mt-0.5 shrink-0 text-haze" />
        <div>
          <p className="font-semibold">{t('identity.title')}</p>
          <p className="mt-0.5 text-sm text-haze">{t('identity.body')}</p>
        </div>
      </div>
      <Button
        variant="lit"
        className="mt-4"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          api
            .post<IdentityStart>('/me/identity/start', {})
            .then((result) => {
              window.location.assign(result.body.url);
            })
            .catch((failure: unknown) => {
              setError(t(errorKey(failure)));
              setBusy(false);
            });
        }}
      >
        {busy ? t('identity.opening') : t('identity.verify')}
      </Button>
      {error ? <p className="mt-2 text-sm text-ember">{error}</p> : null}
      <p className="mt-3 text-xs text-haze">{t('identity.privacy')}</p>
    </section>
  );
}
