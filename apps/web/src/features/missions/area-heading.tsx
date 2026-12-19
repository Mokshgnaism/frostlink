// The area the screen is about, as a street sign, with a chooser when there are several.
import { useTranslation } from 'react-i18next';
import type { useCurrentArea } from '../../lib/area.ts';

export function AreaHeading({
  current,
  title,
}: {
  current: ReturnType<typeof useCurrentArea>;
  title?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        {title ? <p className="text-sm font-semibold text-haze">{title}</p> : null}
        <h1 className="sign text-[1.75rem] leading-tight">
          {current.area?.name ?? t('nearby.noArea')}
        </h1>
      </div>
      {current.areas.length > 1 ? (
        <label className="text-sm text-haze">
          <span className="sr-only">{t('nearby.chooseArea')}</span>
          <select
            value={current.areaId ?? ''}
            onChange={(event) => {
              current.choose(event.target.value);
            }}
            className="min-h-12 rounded-field border-2 border-mist bg-night px-3 font-semibold text-frost"
          >
            {current.areas.map((area) => (
              <option key={area.areaId} value={area.areaId}>
                {area.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
