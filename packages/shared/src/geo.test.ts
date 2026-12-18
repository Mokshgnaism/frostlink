import { describe, expect, it } from 'vitest';
import { geohashEncode, geohashesCovering, haversineMetres, roundLatLng } from './geo.ts';

describe('haversineMetres', () => {
  it('is zero for the same point', () => {
    expect(haversineMetres({ lat: 23.81, lng: 86.44 }, { lat: 23.81, lng: 86.44 })).toBe(0);
  });

  it('measures 0.01° of latitude as about 1.11 km', () => {
    const d = haversineMetres({ lat: 23.8, lng: 86.44 }, { lat: 23.81, lng: 86.44 });
    expect(d).toBeGreaterThan(1100);
    expect(d).toBeLessThan(1120);
  });
});

describe('roundLatLng', () => {
  it('SAF-8: rounds a duty base to 0.001° (~100 m)', () => {
    expect(roundLatLng({ lat: 23.81437, lng: 86.44162 }, 0.001)).toEqual({
      lat: 23.814,
      lng: 86.442,
    });
  });
});

describe('geohash', () => {
  it('matches the reference encoding', () => {
    // Reference value from the geohash.org definition (57.64911, 10.40744 → u4pruydqqvj).
    expect(geohashEncode({ lat: 57.64911, lng: 10.40744 }, 11)).toBe('u4pruydqqvj');
  });

  it('HOM-2: the cells covering 1 km include the cell of a point 900 m away in any direction', () => {
    const centre = { lat: 23.8143, lng: 86.4412 };
    const cells = geohashesCovering(centre, 1000, 5);
    for (const [dLat, dLng] of [
      [0.0081, 0],
      [-0.0081, 0],
      [0, 0.0088],
      [0, -0.0088],
    ] as const) {
      const point = { lat: centre.lat + dLat, lng: centre.lng + dLng };
      expect(haversineMetres(centre, point)).toBeLessThan(1000);
      expect(cells).toContain(geohashEncode(point, 5));
    }
    expect(cells.length).toBeLessThanOrEqual(9);
  });
});
