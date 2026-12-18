// Pilot areas (Users table, pk AREAS, sk AREA#<id>; design §5.5). Owner: P1.
import type { AreaId, LatLng, UserId } from '@frostlink/shared';

export interface AreaRecord {
  areaId: AreaId;
  name: string;
  centre: LatLng;
  radiusM: number;
  /** Manager user ID → their partner group. Changed with the manager's profile (MAN-4). */
  managers: Record<UserId, string>;
}

/** Port: read pilot areas. Areas are created by scripts/seed.ts. */
export interface AreaStore {
  get(areaId: AreaId): Promise<AreaRecord | null>;
  list(): Promise<AreaRecord[]>;
  /** Creates or replaces an area (seed only). */
  put(area: AreaRecord): Promise<void>;
}
