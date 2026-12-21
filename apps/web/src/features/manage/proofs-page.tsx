// Delivery videos for managers (21 Dec): only the risky ones. Trusted partners' videos pass at
// once; these are new partners, spot checks, complaints, earlier rejections and low ratings,
// riskiest first, in the manager's own areas. Each shows why it is here. Spot checks and new
// partners pass after 30 minutes if nobody checks; the others wait for a person.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useDecideProof, useManagerProofs } from '../../lib/rewards-queries.ts';

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 15_000);
    return () => {
      window.clearInterval(id);
    };
  }, []);
  return now;
}

export function ProofsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const list = useManagerProofs();
  const decide = useDecideProof();
  const now = useNow();
  const items = list.data?.items ?? [];

  return (
    <Screen tabs back="/" title={t('proof.queueTitle')}>
      <div className="max-w-3xl">
        <p className="text-haze">{t('proof.queueBody')}</p>
        {decide.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(decide.error))}
            </Notice>
          </div>
        ) : null}
        {list.isPending ? (
          <ListSkeleton rows={2} />
        ) : list.error ? (
          <div className="mt-4">
            <Notice tone="danger" icon={<WarningIcon />}>
              {t(errorKey(list.error))}
            </Notice>
          </div>
        ) : items.length === 0 ? (
          <p className="mt-6 text-haze">{t('proof.noneWaiting')}</p>
        ) : (
          <ul className="mt-6 space-y-4">
            {items.map((proof) => {
              const minutes = Math.max(0, Math.ceil((Date.parse(proof.dueAt) - now) / 60_000));
              return (
                <li
                  key={`${proof.incidentId}/${proof.partner.userId}`}
                  className="rounded-group border border-mist p-4"
                >
                  <p className="font-semibold">
                    {t('proof.byPartner', {
                      name: proof.partner.displayName || t('missions.someone'),
                      category: t(`category.${proof.category}`),
                    })}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2" aria-label={t('proof.whyLabel')}>
                    {proof.reasons.map((reason) => (
                      <li
                        key={reason}
                        className="inline-flex items-center gap-1.5 rounded-full border border-mist px-2.5 py-0.5 text-sm"
                      >
                        <WarningIcon size={14} />
                        {t(`proof.why.${reason}`)}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm text-haze">
                    {proof.hold ? t('proof.heldNote') : t('proof.autoIn', { count: minutes })}
                  </p>
                  {proof.videoUrl ? (
                    <video
                      src={proof.videoUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="mt-3 max-h-80 w-full rounded-field bg-night"
                    />
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-3">
                    <Button
                      variant="lit"
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate(
                          {
                            incidentId: proof.incidentId,
                            userId: proof.partner.userId,
                            approve: true,
                          },
                          {
                            onSuccess: () => {
                              toast(t('proof.approvedToast'));
                            },
                          },
                        );
                      }}
                    >
                      {t('proof.approve')}
                    </Button>
                    <Button
                      disabled={decide.isPending}
                      onClick={() => {
                        decide.mutate(
                          {
                            incidentId: proof.incidentId,
                            userId: proof.partner.userId,
                            approve: false,
                          },
                          {
                            onSuccess: () => {
                              toast(t('proof.rejectedToast'));
                            },
                          },
                        );
                      }}
                    >
                      {t('proof.reject')}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Screen>
  );
}
