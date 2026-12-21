// One category (e.g. Blankets): choose what you can afford to give, then bring it to someone
// nearby who asked for it. "People nearby" are the requests FrostLink has offered to you: only
// approved, on-duty volunteers get offers (MAT-1), and accepting one is the normal accept (MAT-3).
import type { IncidentSummary } from '@frostlink/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';
import { Button, ButtonLink } from '../../components/ui/button.tsx';
import { CheckIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { Notice, Screen } from '../../components/ui/screen.tsx';
import { ListSkeleton } from '../../components/ui/skeleton.tsx';
import { useToast } from '../../components/ui/toast.tsx';
import { errorKey } from '../../lib/api.ts';
import { useAccept, useIncidents } from '../../lib/incident-queries.ts';
import { useMe } from '../../lib/queries.ts';
import { formatTime } from '../../lib/time.ts';
import { localPrice, useMyMoney } from '../../lib/money.ts';
import { DutyBanner } from '../volunteer/duty-status.tsx';
import { CATALOGUE, CategoryIcon, isHelpCategory, type HelpCategory } from './catalogue.tsx';
import { PayForIt } from './pay-for-it.tsx';

function ItemChooser({
  category,
  value,
  onChange,
}: {
  category: HelpCategory;
  value: string | null;
  onChange: (item: string) => void;
}) {
  const { t } = useTranslation();
  const money = useMyMoney();
  return (
    <div role="radiogroup" aria-label={t('help.chooseTitle')} className="grid gap-3 md:grid-cols-3">
      {CATALOGUE[category].map(({ id: item, inr }) => {
        const chosen = item === value;
        const price =
          inr[1] === 0
            ? t('help.free')
            : t('help.priceRange', {
                low: localPrice(inr[0], money),
                high: localPrice(inr[1], money),
              });
        return (
          <button
            key={item}
            type="button"
            role="radio"
            aria-checked={chosen}
            onClick={() => {
              onChange(item);
            }}
            className={`flex flex-col gap-2 rounded-group border-2 p-4 text-left transition-colors ${
              chosen ? 'border-lamp bg-fog' : 'border-mist hover:border-haze'
            }`}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="font-semibold">{t(`help.items.${item}.name`)}</span>
              {chosen ? <CheckIcon size={20} className="shrink-0 text-lamp" /> : null}
            </span>
            <span className="sign text-lg">{price}</span>
            <span className="text-sm text-haze">{t(`help.items.${item}.note`)}</span>
          </button>
        );
      })}
    </div>
  );
}

function NeedRow({ incident, item }: { incident: IncidentSummary; item: string | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const accept = useAccept(incident.incidentId);
  const left = incident.placesTotal - incident.placesTaken;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{t('help.peopleNeed', { count: left })}</p>
        <p className="text-sm text-haze">
          {incident.roughDistanceM !== null && incident.roughDistanceM !== undefined
            ? t('help.distance', { km: (incident.roughDistanceM / 1000).toFixed(1) })
            : t('help.distanceUnknown')}
        </p>
        {incident.needBy ? (
          <p className="text-sm text-haze">
            {t('help.needBy', { time: formatTime(incident.needBy) })}
          </p>
        ) : null}
        {accept.error ? (
          <p className="mt-1 text-sm text-ember">{t(errorKey(accept.error))}</p>
        ) : null}
      </div>
      <Button
        variant="lit"
        disabled={!item || accept.isPending}
        onClick={() => {
          accept.mutate(
            {},
            {
              onSuccess: () => {
                toast(t('help.bringing', { item: item ? t(`help.items.${item}.name`) : '' }));
                void navigate(`/incidents/${incident.incidentId}`);
              },
            },
          );
        }}
      >
        {t('help.bring')}
      </Button>
    </li>
  );
}

function PeopleNearby({ category, item }: { category: HelpCategory; item: string | null }) {
  const { t } = useTranslation();
  const me = useMe();
  const volunteer = me.data?.volunteer;
  const approved =
    !!volunteer &&
    !volunteer.suspended &&
    (volunteer.status === 'APPROVED' || volunteer.status === 'TRUSTED');
  const offers = useIncidents('OFFERS', approved);

  if (me.isPending) return <ListSkeleton rows={2} />;
  if (!approved) {
    return (
      <div className="max-w-2xl rounded-group border border-mist p-5">
        <p>
          {volunteer?.status === 'APPLICANT' ? t('help.waitingApproval') : t('help.onlyVolunteers')}
        </p>
        {!volunteer ? (
          <ButtonLink to="/volunteer/apply" variant="lit" className="mt-4">
            {t('volunteer.notApplied')}
          </ButtonLink>
        ) : null}
      </div>
    );
  }
  const needs = (offers.data?.items ?? []).filter(
    (incident) =>
      incident.category === category &&
      incident.state === 'OPEN' &&
      incident.placesTaken < incident.placesTotal,
  );
  return (
    <>
      <DutyBanner />
      {offers.isPending ? (
        <ListSkeleton rows={2} />
      ) : offers.error ? (
        <div className="mt-4">
          <Notice tone="danger" icon={<WarningIcon />}>
            {t(errorKey(offers.error))}
          </Notice>
        </div>
      ) : needs.length === 0 ? (
        <p className="mt-4 max-w-2xl text-haze">
          {t('help.noneNearby', { category: t(`category.${category}`) })}
        </p>
      ) : (
        <>
          {!item ? <p className="mt-4 text-sm text-haze">{t('help.chooseFirst')}</p> : null}
          <ul className="mt-2 max-w-3xl divide-y divide-mist border-y border-mist">
            {needs.map((incident) => (
              <NeedRow key={incident.incidentId} incident={incident} item={item} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function HelpCategoryPage() {
  const { t } = useTranslation();
  const { category } = useParams();
  const [item, setItem] = useState<string | null>(null);
  if (!isHelpCategory(category)) return <Navigate to="/" replace />;

  return (
    <Screen back="/" wide>
      <div className="flex items-center gap-4">
        <span className="grid size-14 place-items-center rounded-group bg-fog text-lamp">
          <CategoryIcon category={category} size={32} />
        </span>
        <div>
          <h1 className="sign text-2xl">{t(`category.${category}`)}</h1>
          <p className="text-haze">{t(`category.${category}_hint`)}</p>
        </div>
      </div>

      <section className="mt-8" aria-labelledby="choose">
        <h2 id="choose" className="sign text-xl">
          {t('help.chooseTitle')}
        </h2>
        <p className="mt-1 mb-4 text-sm text-haze">{t('help.priceGuide')}</p>
        <ItemChooser category={category} value={item} onChange={setItem} />
      </section>

      <section className="mt-10" aria-labelledby="pay-for-it">
        <h2 id="pay-for-it" className="sign text-xl">
          {t('funding.payTitle', { category: t(`category.${category}`) })}
        </h2>
        <p className="mt-1 mb-3 text-sm text-haze">{t('funding.payBody')}</p>
        <PayForIt
          category={category}
          item={CATALOGUE[category].find((candidate) => candidate.id === item) ?? null}
        />
      </section>

      <section className="mt-10" aria-labelledby="nearby-need">
        <h2 id="nearby-need" className="sign text-xl">
          {t('help.nearbyTitle', { category: t(`category.${category}`) })}
        </h2>
        <PeopleNearby category={category} item={item} />
      </section>

      <section className="mt-10 max-w-2xl border-t border-mist pt-6">
        <p className="text-haze">{t('help.needItYourself')}</p>
        <ButtonLink to="/report?type=HELP" className="mt-3">
          {t('incidents.report')}
        </ButtonLink>
      </section>
    </Screen>
  );
}
