// 1–5 stars for a delivery, given by the reporter when confirming (21 Dec). A real radio group,
// so it works with a keyboard and a screen reader; the number is said in words too.
import { useTranslation } from 'react-i18next';

export function StarRating({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rating: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset>
      <legend className="font-semibold">{t('incident.rateTitle')}</legend>
      <div role="radiogroup" aria-label={t('incident.rateTitle')} className="mt-2 flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => {
          const lit = value !== null && star <= value;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={t('incident.stars', { count: star })}
              onClick={() => {
                onChange(star);
              }}
              className={`grid size-11 place-items-center rounded-field text-3xl leading-none transition-colors hover:bg-fog ${
                lit ? 'text-lamp' : 'text-mist'
              }`}
            >
              <span aria-hidden="true">★</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-sm text-haze">
        {value === null ? t('incident.rateOptional') : t('incident.stars', { count: value })}
      </p>
    </fieldset>
  );
}
