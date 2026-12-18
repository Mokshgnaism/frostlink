// Port: who lives near a point, for alerts near home (HOM-2, HOM-3). Owner: P1.
// Used by whoever writes the Event for a new disaster or road block (P2/P3): put the returned
// users in its notify[] list. Never log or return the homes themselves (HOM-5).
import type { LatLng, UserId } from '@frostlink/shared';

export interface ResidentDirectory {
  /** Users who saved a home within `radiusM` metres of the point, nearest first. */
  residentsNear(point: LatLng, radiusM: number): Promise<UserId[]>;
}
