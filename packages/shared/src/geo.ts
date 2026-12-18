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

// ------------------------------------------------------------------ geohash

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

/** Geohash of a point (standard base-32 alphabet). Precision 5 ≈ 4.9 km × 4.9 km at the equator. */
export function geohashEncode(point: LatLng, precision: number): string {
  let latMin = -90;
  let latMax = 90;
  let lngMin = -180;
  let lngMax = 180;
  let hash = '';
  let bits = 0;
  let value = 0;
  let evenBit = true;
  while (hash.length < precision) {
    if (evenBit) {
      const mid = (lngMin + lngMax) / 2;
      if (point.lng >= mid) {
        value = value * 2 + 1;
        lngMin = mid;
      } else {
        value *= 2;
        lngMax = mid;
      }
    } else {
      const mid = (latMin + latMax) / 2;
      if (point.lat >= mid) {
        value = value * 2 + 1;
        latMin = mid;
      } else {
        value *= 2;
        latMax = mid;
      }
    }
    evenBit = !evenBit;
    bits += 1;
    if (bits === 5) {
      hash += BASE32.charAt(value);
      bits = 0;
      value = 0;
    }
  }
  return hash;
}

/** Size of a geohash cell at this precision, in degrees. */
function cellSize(precision: number): { lat: number; lng: number } {
  const totalBits = precision * 5;
  const lngBits = Math.ceil(totalBits / 2);
  const latBits = Math.floor(totalBits / 2);
  return { lat: 180 / 2 ** latBits, lng: 360 / 2 ** lngBits };
}

/**
 * The cell containing the point and every cell within `radiusM` of it: enough cells to cover a
 * circle of that radius. Query all of them, then filter by real distance.
 */
export function geohashesCovering(point: LatLng, radiusM: number, precision: number): string[] {
  const size = cellSize(precision);
  const latStep = radiusM / 111_320;
  const lngStep = radiusM / (111_320 * Math.max(0.01, Math.cos((point.lat * Math.PI) / 180)));
  const latRings = Math.ceil(latStep / size.lat);
  const lngRings = Math.ceil(lngStep / size.lng);
  const cells = new Set<string>();
  for (let dy = -latRings; dy <= latRings; dy += 1) {
    for (let dx = -lngRings; dx <= lngRings; dx += 1) {
      const lat = Math.max(-89.999999, Math.min(89.999999, point.lat + dy * size.lat));
      let lng = point.lng + dx * size.lng;
      if (lng >= 180) lng -= 360;
      if (lng < -180) lng += 360;
      cells.add(geohashEncode({ lat, lng }, precision));
    }
  }
  return [...cells].sort();
}
