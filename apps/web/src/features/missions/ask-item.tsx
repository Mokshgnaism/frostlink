// A mission request (MRQ): someone's idea in their words, and how many would join. It reads
// as a quote, not a card. Managers can host it or decline it with a reason (MRQ-3).
import type { MissionAsk } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, ButtonLink, TextButton } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/fields.tsx';
import { CheckIcon } from '../../components/ui/icons.tsx';
import { StatusBadge } from '../../components/ui/status.tsx';
import { errorKey } from '../../lib/api.ts';
import { useDeclineAsk, useSupportAsk } from '../../lib/mission-queries.ts';
import { formatDate } from '../../lib/time.ts';

export function AskItem({ ask, canDecide }: { ask: MissionAsk; canDecide: boolean }) {
  const { t } = useTranslation();
  const support = useSupportAsk();
  const decline = useDeclineAsk();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const open = ask.state === 'OPEN';

  return (
    <article className="py-5">
      <p className="text-sm text-haze">
        {t('asks.asked', {
          name: ask.asker.displayName || t('missions.someone'),
          type: t(`missionType.${ask.type}`),
        })}
        {ask.wantedBy ? ` ${t('asks.wantedBy', { date: formatDate(ask.wantedBy) })}` : null}
      </p>
      <blockquote className="mt-1.5 border-l-4 border-mist pl-3.5 text-lg leading-snug">
        {ask.idea}
      </blockquote>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {open ? (
          <Button
            className={ask.supportedByMe ? 'ring-2 ring-frost/70' : ''}
            aria-pressed={ask.supportedByMe}
            disabled={ask.supportedByMe || support.isPending}
            onClick={() => {
              support.mutate(ask.requestId);
            }}
          >
            {ask.supportedByMe ? <CheckIcon size={18} /> : null}
            {ask.supportedByMe ? t('asks.youdJoin') : t('asks.idJoin')}
          </Button>
        ) : null}
        <span className="text-sm text-haze">{t('asks.supporters', { count: ask.supporters })}</span>
        {ask.state === 'HOSTED' && ask.missionId ? (
          <Link
            to={`/missions/${ask.missionId}`}
            className="font-semibold underline decoration-mist decoration-2 underline-offset-4 hover:decoration-lamp"
          >
            {t('asks.hosted')}
          </Link>
        ) : null}
        {ask.state === 'DECLINED' ? (
          <StatusBadge tone="stopped">{t('asks.declined')}</StatusBadge>
        ) : null}
      </div>
      {ask.state === 'DECLINED' && ask.declineReason ? (
        <p className="mt-2 text-sm text-haze">{ask.declineReason}</p>
      ) : null}
      {support.isError ? (
        <p role="alert" className="mt-2 text-sm text-ember">
          {t(errorKey(support.error))}
        </p>
      ) : null}

      {canDecide && open ? (
        declining ? (
          <form
            className="mt-4 space-y-3 rounded-group bg-fog p-4"
            onSubmit={(event) => {
              event.preventDefault();
              decline.mutate({ requestId: ask.requestId, reason: reason.trim() });
            }}
          >
            <TextField
              label={t('asks.declineReason')}
              hint={t('asks.declineHint')}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
              }}
              error={decline.isError ? t(errorKey(decline.error)) : undefined}
            />
            <div className="flex gap-3">
              <Button
                type="submit"
                variant="danger"
                disabled={reason.trim().length < 3 || decline.isPending}
              >
                {t('asks.decline')}
              </Button>
              <TextButton
                onClick={() => {
                  setDeclining(false);
                }}
              >
                {t('app.cancel')}
              </TextButton>
            </div>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap gap-x-5">
            <ButtonLink to={`/missions/new?request=${ask.requestId}&type=${ask.type}`}>
              {t('asks.host')}
            </ButtonLink>
            <TextButton
              onClick={() => {
                setDeclining(true);
              }}
            >
              {t('asks.decline')}
            </TextButton>
          </div>
        )
      ) : null}
    </article>
  );
}
