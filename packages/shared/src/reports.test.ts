import { describe, expect, it } from 'vitest';
import { CreateReportRequestSchema, needsEmergencyCall } from './reports.ts';

const gpsLocation = {
  point: { lat: 23.8143, lng: 86.4412 },
  accuracyM: 12,
  source: 'GPS',
  landmark: '',
} as const;

describe('CreateReportRequestSchema', () => {
  it('REP-2: names the missing field for a short hazard description', () => {
    const result = CreateReportRequestSchema.safeParse({
      type: 'ROAD_BLOCK',
      category: 'FOG',
      description: 'too short',
      hurtOrTrapped: 'NO',
      stillHappening: 'YES',
      location: gpsLocation,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['description']);
  });

  it('REP-3: works without GPS when a landmark says where', () => {
    const result = CreateReportRequestSchema.safeParse({
      type: 'HELP',
      category: 'BLANKETS',
      quantity: 4,
      people: 3,
      needBy: '2026-12-19T18:30:00Z',
      sensitive: 'NO',
      reporterStaying: true,
      location: { source: 'NONE', landmark: 'Behind the Penman auditorium bus stop' },
    });
    expect(result.success).toBe(true);
  });

  it('REP-3: a rough fix with no landmark is refused on the landmark field', () => {
    const result = CreateReportRequestSchema.safeParse({
      type: 'DISASTER',
      category: 'FIRE',
      description: 'Hut fire near the market, spreading to the next stall',
      hurtOrTrapped: 'NOT_SURE',
      stillHappening: 'YES',
      location: { ...gpsLocation, accuracyM: 900 },
    });
    expect(result.error?.issues[0]?.path).toEqual(['location', 'landmark']);
  });

  it('REP-1: refuses a category from another type', () => {
    const result = CreateReportRequestSchema.safeParse({
      type: 'ROAD_BLOCK',
      category: 'BLANKETS',
      description: 'Truck stalled across both lanes near gate 2',
      hurtOrTrapped: 'NO',
      stillHappening: 'YES',
      location: gpsLocation,
    });
    expect(result.success).toBe(false);
  });

  it('REP-4: Call 112 for every disaster and whenever someone is hurt or trapped', () => {
    expect(needsEmergencyCall('DISASTER')).toBe(true);
    expect(needsEmergencyCall('ROAD_BLOCK', 'YES')).toBe(true);
    expect(needsEmergencyCall('ROAD_BLOCK', 'NOT_SURE')).toBe(false);
    expect(needsEmergencyCall('HELP')).toBe(false);
  });
});
