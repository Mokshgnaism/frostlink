// The three report types as road-sign plates: a signage pictogram on its sign colour, then the
// name in the signage face. Warning signs are red triangles; information signs are calm.
import type { ReportType } from '@frostlink/shared';
import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { BarrierSign, BlanketsSign, ChevronIcon, HazardSign } from './ui/icons.tsx';

const SIGNS: Record<ReportType, { ground: string; icon: ReactNode }> = {
  HELP: { ground: 'var(--color-ice)', icon: <BlanketsSign /> },
  ROAD_BLOCK: { ground: 'var(--color-frost)', icon: <BarrierSign /> },
  DISASTER: { ground: 'var(--color-ember)', icon: <HazardSign /> },
};

/** The pictogram is drawn in night ink; its cut-outs show the sign colour (--sign-ground). */
export function TypeSign({ type, size = 'md' }: { type: ReportType; size?: 'sm' | 'md' }) {
  const sign = SIGNS[type];
  const style = {
    background: sign.ground,
    color: 'var(--color-night)',
    '--sign-ground': sign.ground,
  } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-xl ${size === 'md' ? 'size-14' : 'size-10'}`}
      style={style}
    >
      {size === 'md' ? (
        sign.icon
      ) : (
        <span className="grid size-7 place-items-center [&>svg]:size-7">{sign.icon}</span>
      )}
    </span>
  );
}

export function ReportPlate({ type }: { type: ReportType }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/report?type=${type}`}
      className="group flex min-h-22 items-center gap-4 rounded-plate bg-fog px-4 py-4 transition-colors hover:bg-mist/70"
    >
      <TypeSign type={type} />
      <span className="min-w-0 flex-1">
        <span className="sign block text-lg leading-tight">{t(`reportType.${type}`)}</span>
        <span className="mt-1 block text-sm text-haze">{t(`reportType.${type}_hint`)}</span>
      </span>
      <ChevronIcon className="text-haze transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}
