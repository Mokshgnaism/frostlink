// The locality at a point ("Saraidhela, Dhanbad"), from Amazon Location's reverse geocoding,
// called with the page's map key (the key allows only map tiles and this lookup). Always called
// with a point already rounded to about 100 m. Returns null when there's no key or no answer.
import type { LatLng } from '@frostlink/shared';
import { config } from '../config.ts';

interface ReverseGeocodeResponse {
  ResultItems?: {
    Title?: string;
    Address?: {
      Locality?: string;
      District?: string;
      SubDistrict?: string;
      SubRegion?: { Name?: string };
    };
  }[];
}

export async function placeNameAt(point: LatLng): Promise<string | null> {
  if (!config.mapKey) return null;
  try {
    const response = await fetch(
      `https://places.geo.${config.mapRegion}.amazonaws.com/v2/reverse-geocode?key=${encodeURIComponent(config.mapKey)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          QueryPosition: [point.lng, point.lat],
          MaxResults: 1,
          Language: 'en',
        }),
      },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as ReverseGeocodeResponse;
    const item = body.ResultItems?.[0];
    if (!item) return null;
    const address = item.Address ?? {};
    // Neighbourhood first, then the town: "Saraidhela, Dhanbad".
    const parts = [
      address.District ?? address.SubDistrict,
      address.Locality ?? address.SubRegion?.Name,
    ].filter((part): part is string => Boolean(part));
    const unique = parts.filter((part, index) => parts.indexOf(part) === index);
    return unique.length > 0 ? unique.join(', ') : (item.Title ?? null);
  } catch {
    return null;
  }
}
