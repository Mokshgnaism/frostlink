// Where the person says they are, asked once after sign-in and shown at the top of Home.
// Either a GPS reading rounded to about 100 m (never the exact point, SAF-3) or a place they
// typed. Kept on this phone; FrostLink's server never receives it. Only the rounded point goes
// to Amazon Location, once, to look up the locality name (lib/place-name.ts).
import { haversineMetres, roundLatLng, type Area, type LatLng } from '@frostlink/shared';
import { useSyncExternalStore } from 'react';

export type Here =
  | {
      kind: 'GPS';
      point: LatLng;
      accuracyM: number;
      areaId: string | null;
      /** Locality from Amazon Location, filled in a moment after the reading. */
      placeName?: string | null;
      at: string;
    }
  | { kind: 'TYPED'; text: string; at: string };

const KEY = 'frostlink.here';
/** About 100 m, the same rounding as a saved home or a duty base. */
const STEP = 0.001;
const listeners = new Set<() => void>();
let cached: Here | null = read();

function read(): Here | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Here) : null;
  } catch {
    return null;
  }
}

function save(next: Here | null) {
  cached = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Private mode: kept until reload.
  }
  for (const listener of listeners) listener();
}

/** The area whose circle holds the point, nearest centre first; null outside every area. */
export function areaAt(point: LatLng, areas: Area[]): Area | null {
  return (
    areas
      .map((area) => ({ area, distance: haversineMetres(point, area.centre) }))
      .filter(({ area, distance }) => distance <= area.radiusM)
      .sort((a, b) => a.distance - b.distance)[0]?.area ?? null
  );
}

/** Saves the reading rounded to about 100 m and returns that rounded point. */
export function saveGpsHere(point: LatLng, accuracyM: number, areaId: string | null): LatLng {
  const rounded = roundLatLng(point, STEP);
  save({
    kind: 'GPS',
    point: rounded,
    accuracyM: Math.max(100, accuracyM),
    areaId,
    placeName: null,
    at: new Date().toISOString(),
  });
  return rounded;
}

/** Adds the locality name once the lookup answers (only if the reading is still the same). */
export function setHerePlaceName(point: LatLng, placeName: string) {
  const here = cached;
  if (here?.kind !== 'GPS' || here.point.lat !== point.lat || here.point.lng !== point.lng) return;
  save({ ...here, placeName });
}

export function saveTypedHere(text: string) {
  save({ kind: 'TYPED', text: text.trim(), at: new Date().toISOString() });
}

export function clearHere() {
  save(null);
}

export function useHere(): Here | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => cached,
  );
}
