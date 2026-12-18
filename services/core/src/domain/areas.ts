// Pilot areas and who manages them (design §5.5, p1 doc §3.9). Owner: P1.
import type { AreaRecord, AreaStore, UserRecord } from '@frostlink/backend';
import {
  DomainError,
  haversineMetres,
  type Area,
  type AreaId,
  type LatLng,
  type PersonRef,
} from '@frostlink/shared';

/** The public view of an area: no manager names (p1 doc §3.9). */
export function toArea(area: AreaRecord): Area {
  return {
    areaId: area.areaId,
    name: area.name,
    centre: area.centre,
    radiusM: area.radiusM,
    managerGroups: [...new Set(Object.values(area.managers))].sort(),
  };
}

/** The nearest of these areas whose circle contains the point, or null. */
export function findAreaContaining(areas: AreaRecord[], point: LatLng): AreaRecord | null {
  let best: { area: AreaRecord; distance: number } | null = null;
  for (const area of areas) {
    const distance = haversineMetres(area.centre, point);
    if (distance <= area.radiusM && (!best || distance < best.distance)) {
      best = { area, distance };
    }
  }
  return best?.area ?? null;
}

/** True if the user may act as a manager in this area. The admin manages every area. */
export function managesArea(user: UserRecord, areaId: AreaId): boolean {
  return user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(areaId));
}

/** How the user appears to others in records (TRU-7): their first name, never their email. */
export function personRef(user: UserRecord): PersonRef {
  return { userId: user.userId, displayName: user.displayName ?? user.fullName ?? '' };
}

/** Loads every area, failing with AREA_NOT_FOUND (naming the field) if one doesn't exist. */
export async function requireAreas(
  areaStore: AreaStore,
  areaIds: AreaId[],
  field: string,
): Promise<AreaRecord[]> {
  const areas = await Promise.all(areaIds.map((areaId) => areaStore.get(areaId)));
  return areas.map((area, index) => {
    if (!area) {
      throw new DomainError('AREA_NOT_FOUND', `No area ${String(areaIds[index])}`, { field });
    }
    return area;
  });
}
