// Which area the feed shows (plan §4: one area at a time). The person's own choice wins and is
// remembered on this phone; otherwise the area they manage, volunteer in, or applied to.
import type { Area, AreaId, Me } from '@frostlink/shared';
import { useState } from 'react';
import { useAreas, useMe } from './queries.ts';

const STORAGE_KEY = 'frostlink.area';

function defaultArea(me: Me | undefined, areas: Area[]): AreaId | null {
  const preferred = [
    ...(me?.managerOf ?? []),
    ...(me?.volunteer?.approval?.areaIds ?? []),
    me?.volunteer?.applicationAreaId,
  ].find((areaId) => areaId && areas.some((area) => area.areaId === areaId));
  return preferred ?? areas[0]?.areaId ?? null;
}

export function useCurrentArea() {
  const me = useMe();
  const areas = useAreas();
  const [chosen, setChosen] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const items = areas.data?.items ?? [];
  const areaId =
    chosen && items.some((area) => area.areaId === chosen) ? chosen : defaultArea(me.data, items);
  return {
    areaId,
    area: items.find((area) => area.areaId === areaId) ?? null,
    areas: items,
    isPending: areas.isPending || me.isPending,
    choose: (next: AreaId) => {
      localStorage.setItem(STORAGE_KEY, next);
      setChosen(next);
    },
  };
}
