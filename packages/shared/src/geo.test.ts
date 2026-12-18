import { describe, expect, it } from 'vitest';
import { haversineMetres, roundLatLng } from './geo.ts';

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
