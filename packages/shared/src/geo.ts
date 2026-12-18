// Distance and rounding helpers (design §5.3, §5.4). Pure functions, no I/O.
import type { LatLng } from './common.ts';

const EARTH_RADIUS_M = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Great-circle distance in metres (haversine). Good to a few metres at pilot scale. */
export function haversineMetres(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rounds both coordinates to the nearest multiple of `step` degrees (e.g. 0.001 ≈ 100 m). */
export function roundLatLng(point: LatLng, step: number): LatLng {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  const round = (value: number): number =>
    Number((Math.round(value / step) * step).toFixed(decimals));
  return { lat: round(point.lat), lng: round(point.lng) };
}
