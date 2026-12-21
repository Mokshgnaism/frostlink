// Who pays for this request (21 Dec): "Wool blanket, ₹650 by UPI, paid by Asha". The item
// comes from the FrostLink/NGO stock; the delivery partner earns the delivery fee once their
// video is verified.
import type { IncidentDetail } from '@frostlink/shared';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '../../components/ui/status.tsx';
import { formatMoney } from '../../lib/money.ts';

export function FundingPanel({ incident }: { incident: IncidentDetail }) {
  const { t } = useTranslation();
  const funding = incident.funding;
  if (!funding) return null;
  const paid = funding.state !== 'PENDING';
  return (
    <section className="rounded-group border border-mist p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t('funding.title')}</h2>
        <StatusBadge tone={paid ? 'ok' : 'waiting'}>
          {t(`payment.state.${funding.state}`)}
        </StatusBadge>
      </div>
      <p className="mt-1">
        {incident.isFunder
          ? t('funding.youPay', { item: funding.item })
          : t('funding.paidBy', { item: funding.item, name: funding.helper.displayName })}
      </p>
      <p className="mt-1 text-sm text-haze">
        {t('funding.amountBy', {
          amount: formatMoney(funding.amount, funding.currency),
          method: t(`payment.method.${funding.method}`),
        })}
      </p>
    </section>
  );
}
