// Mission types as signage plates, like the report types (report-plate.tsx): night ink on a
// calm plate. Every type shares one plate colour; the pictogram carries the difference.
import type { MissionType } from '@frostlink/shared';
import type { CSSProperties, ReactNode } from 'react';
import { CollectSign, CookSign, GatherSign, VisitSign } from './ui/icons.tsx';

const ICONS: Record<MissionType, ReactNode> = {
  COLLECT: <CollectSign />,
  COOK: <CookSign />,
  VISIT: <VisitSign />,
  GATHER: <GatherSign />,
};

export function MissionSign({ type, size = 'md' }: { type: MissionType; size?: 'sm' | 'md' }) {
  const style = {
    background: 'var(--color-frost)',
    color: 'var(--color-night)',
    '--sign-ground': 'var(--color-frost)',
  } as CSSProperties;
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-xl ${size === 'md' ? 'size-14' : 'size-10 [&_svg]:size-7'}`}
      style={style}
    >
      {ICONS[type]}
    </span>
  );
}
