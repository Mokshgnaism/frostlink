// Pay for it (21 Dec): anyone signed in can pay for an open request; the item comes from the
// FrostLink/NGO stock and a verified delivery partner carries it. Shows only the category, how
// many people and when: never a location. Payment: UPI or Razorpay; until their keys are added
// the server records a clearly labelled test payment and no money moves.
import { foodMinimum, localAmount, type FundingNeed, type PaymentStart } from '@frostlink/shared';
import { useState, type SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/button.tsx';
import { TextField } from '../../components/ui/fields.tsx';
import { WarningIcon } from '../../components/ui/icons.tsx';
import { Notice } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useCurrentArea } from '../../lib/area.ts';
import { formatMoney, useMyMoney } from '../../lib/money.ts';
import { openRazorpay } from '../../lib/razorpay.ts';
import { useFund, useFundingNeeds, useVerifyPayment } from '../../lib/rewards-queries.ts';
import { formatAgo } from '../../lib/time.ts';
import type { CatalogueItem, HelpCategory } from './catalogue.tsx';

type Method = 'UPI' | 'RAZORPAY';

function PaymentSheet({
  need,
  category,
  item,
  onDone,
}: {
  need: FundingNeed;
  category: HelpCategory;
  item: CatalogueItem;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const money = useMyMoney();
  const fund = useFund(need.incidentId);
  const verify = useVerifyPayment(need.incidentId);
  const minimum = category === 'FOOD' ? foodMinimum(money) : 1;
  const [amount, setAmount] = useState(String(Math.max(localAmount(item.inr[0], money), minimum)));
  const [method, setMethod] = useState<Method>('UPI');
  const [error, setError] = useState<string | null>(null);
  const [upi, setUpi] = useState<Extract<PaymentStart, { mode: 'UPI' }> | null>(null);
  const [reference, setReference] = useState('');
  const itemName = t(`help.items.${item.id}.name`);

  function onPay(event: SyntheticEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t('payment.amountInvalid'));
      return;
    }
    if (value < minimum) {
      setError(t('payment.belowMinimum', { minimum: formatMoney(minimum, money.currency) }));
      return;
    }
    fund.mutate(
      { item: itemName, amount: value, method },
      {
        onSuccess: (start) => {
          if (start.mode === 'TEST') {
            toast(t('payment.testDone'));
            onDone();
          } else if (start.mode === 'UPI') {
            setUpi(start);
          } else {
            void openRazorpay(start, itemName).then(
              (paid) => {
                verify.mutate(
                  { method: 'RAZORPAY', ...paid },
                  {
                    onSuccess: () => {
                      toast(t('payment.paid'));
                      onDone();
                    },
                  },
                );
              },
              () => {
                setError(t('payment.cancelled'));
              },
            );
          }
        },
        onError: (failure) => {
          setError(t(errorKey(failure)));
        },
      },
    );
  }

  function onUpiDone(event: SyntheticEvent) {
    event.preventDefault();
    if (!/^[0-9A-Za-z]{6,30}$/.test(reference.trim())) {
      setError(t('payment.referenceInvalid'));
      return;
    }
    verify.mutate(
      { method: 'UPI', reference: reference.trim() },
      {
        onSuccess: () => {
          toast(t('payment.upiRecorded'));
          onDone();
        },
        onError: (failure) => {
          setError(t(errorKey(failure)));
        },
      },
    );
  }

  if (upi) {
    const link = `upi://pay?${new URLSearchParams({
      pa: upi.upiId,
      pn: upi.payeeName,
      am: String(upi.amount),
      cu: 'INR',
      tn: upi.note,
    }).toString()}`;
    return (
      <form className="mt-3 space-y-3 rounded-group border border-mist p-4" onSubmit={onUpiDone}>
        <p className="font-semibold">
          {t('payment.upiPay', { amount: formatMoney(upi.amount, 'INR'), upi: upi.upiId })}
        </p>
        <a
          href={link}
          className="lit inline-flex min-h-12 items-center rounded-field px-5 font-semibold"
        >
          {t('payment.openUpiApp')}
        </a>
        <TextField
          label={t('payment.referenceLabel')}
          hint={t('payment.referenceHint')}
          value={reference}
          maxLength={30}
          onChange={(event) => {
            setReference(event.target.value);
            setError(null);
          }}
          error={error ?? undefined}
        />
        <Button type="submit" disabled={verify.isPending}>
          {t('payment.iHavePaid')}
        </Button>
      </form>
    );
  }

  return (
    <form className="mt-3 space-y-4 rounded-group border border-mist p-4" onSubmit={onPay}>
      <p className="font-semibold">{t('payment.title', { item: itemName })}</p>
      <TextField
        label={t('payment.amountLabel', { currency: money.currency })}
        {...(category === 'FOOD'
          ? { hint: t('payment.foodMinimum', { minimum: formatMoney(minimum, money.currency) }) }
          : {})}
        inputMode="decimal"
        value={amount}
        onChange={(event) => {
          setAmount(event.target.value.replace(/[^\d.]/g, ''));
          setError(null);
        }}
        error={error ?? undefined}
      />
      <fieldset>
        <legend className="font-semibold">{t('payment.methodLabel')}</legend>
        <div role="radiogroup" className="mt-2 flex flex-wrap gap-2">
          {(['UPI', 'RAZORPAY'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={method === option}
              onClick={() => {
                setMethod(option);
              }}
              className={`min-h-11 rounded-field border-2 px-4 font-semibold ${
                method === option ? 'border-lamp bg-fog' : 'border-mist hover:border-haze'
              }`}
            >
              {t(`payment.method.${option}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-haze">{t('payment.whereMoneyGoes')}</p>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="lit" disabled={fund.isPending || verify.isPending}>
          {t('payment.pay', { amount: formatMoney(Number(amount) || 0, money.currency) })}
        </Button>
        <Button type="button" onClick={onDone}>
          {t('payment.cancel')}
        </Button>
      </div>
    </form>
  );
}

export function PayForIt({
  category,
  item,
}: {
  category: HelpCategory;
  item: CatalogueItem | null;
}) {
  const { t } = useTranslation();
  const current = useCurrentArea();
  const needs = useFundingNeeds(current.areaId);
  const [open, setOpen] = useState<string | null>(null);
  const list = (needs.data?.items ?? []).filter((need) => need.category === category);
  const free = item !== null && item.inr[1] === 0;

  if (current.isPending || needs.isPending) return <ListSkeleton rows={2} />;
  if (needs.error) {
    return (
      <Notice tone="danger" icon={<WarningIcon />}>
        {t(errorKey(needs.error))}
      </Notice>
    );
  }
  if (list.length === 0) {
    return (
      <p className="max-w-2xl text-haze">
        {t('funding.noneToPay', { category: t(`category.${category}`) })}
      </p>
    );
  }
  return (
    <>
      {!item ? <p className="text-sm text-haze">{t('help.chooseFirst')}</p> : null}
      {free ? <p className="text-sm text-haze">{t('payment.freeItem')}</p> : null}
      <ul className="mt-2 max-w-3xl divide-y divide-mist border-y border-mist">
        {list.map((need) => {
          const people = need.people ?? need.quantity;
          return (
            <li key={need.incidentId} className="py-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {people ? t('help.peopleNeed', { count: people }) : t('funding.someoneNeeds')}
                  </p>
                  <p className="text-sm text-haze">
                    {t('funding.posted', { ago: formatAgo(need.createdAt) })}
                  </p>
                </div>
                {open !== need.incidentId ? (
                  <Button
                    variant="lit"
                    disabled={!item || free}
                    onClick={() => {
                      setOpen(need.incidentId);
                    }}
                  >
                    {t('funding.payForThis')}
                  </Button>
                ) : null}
              </div>
              {open === need.incidentId && item ? (
                <PaymentSheet
                  need={need}
                  category={category}
                  item={item}
                  onDone={() => {
                    setOpen(null);
                  }}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
