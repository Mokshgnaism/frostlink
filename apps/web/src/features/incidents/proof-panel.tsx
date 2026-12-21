// The delivery partner's video (21 Dec): after finishing a delivery, upload a short video of the
// items being handed over. A manager checks it within 30 minutes, or it is approved
// automatically; then the video is deleted for good and the fee goes to the wallet.
import {
  PROOF_CONTENT_TYPES,
  PROOF_MAX_BYTES,
  deliveryFee,
  type IncidentDetail,
} from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { CameraIcon } from '../../components/ui/icons.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { formatMoney, useMyMoney } from '../../lib/money.ts';
import { useUploadProof } from '../../lib/rewards-queries.ts';
import { formatTime } from '../../lib/time.ts';

const TONE = { PENDING: 'waiting', VERIFIED: 'ok', REJECTED: 'stopped' } as const;

export function ProofPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const toast = useToast();
  const money = useMyMoney();
  const upload = useUploadProof(incident.incidentId);
  const [error, setError] = useState<string | null>(null);
  const mine = incident.places.find((place) => place.isMe);
  if (!mine || mine.state !== 'FINISHED') return null;
  const proof = incident.proof;
  const fee = formatMoney(deliveryFee(money), money.currency);

  return (
    <section className="rounded-group border border-mist p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('proof.title')}</h2>
        {proof ? (
          <StatusBadge tone={TONE[proof.state]}>{t(`proof.state.${proof.state}`)}</StatusBadge>
        ) : null}
      </div>

      {!proof ? (
        <>
          <p className="mt-1">{t('proof.ask', { fee })}</p>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-haze">
            <li>{t('proof.tipItems')}</li>
            <li>{t('proof.tipFaces')}</li>
            <li>{t('proof.tipLength')}</li>
          </ul>
          <label className="lit mt-4 inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-field px-5 font-semibold">
            <CameraIcon size={20} />
            {upload.isPending ? t('proof.uploading') : t('proof.record')}
            <input
              type="file"
              accept={PROOF_CONTENT_TYPES.join(',')}
              capture="environment"
              className="sr-only"
              disabled={upload.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                if (!(PROOF_CONTENT_TYPES as readonly string[]).includes(file.type)) {
                  setError(t('proof.wrongType'));
                  return;
                }
                if (file.size > PROOF_MAX_BYTES) {
                  setError(t('proof.tooBig'));
                  return;
                }
                setError(null);
                upload.mutate(file, {
                  onSuccess: () => {
                    toast(t('proof.uploaded'));
                  },
                  onError: (failure) => {
                    setError(t(errorKey(failure)));
                  },
                });
              }}
            />
          </label>
          {error ? <p className="mt-2 text-sm text-ember">{error}</p> : null}
          <p className="mt-3 text-sm text-haze">{t('proof.privacy')}</p>
        </>
      ) : proof.state === 'PENDING' ? (
        <p className="mt-1">
          {proof.hold
            ? t('proof.waitingHeld')
            : t('proof.waiting', { time: formatTime(proof.dueAt) })}
        </p>
      ) : proof.state === 'VERIFIED' ? (
        <p className="mt-1">
          {t(
            !proof.auto
              ? 'proof.verified'
              : proof.decidedAt === proof.uploadedAt
                ? 'proof.verifiedTrusted'
                : 'proof.verifiedAuto',
            { fee },
          )}{' '}
          <Link
            to="/wallet"
            className="font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
          >
            {t('proof.seeWallet')}
          </Link>
        </p>
      ) : (
        <p className="mt-1">{t('proof.rejected')}</p>
      )}
    </section>
  );
}
