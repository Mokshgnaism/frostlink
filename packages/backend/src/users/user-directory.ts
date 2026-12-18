// Port: the lookups the manager and admin endpoints need beyond a single profile. Owner: P1.
import type { AreaId, UserId, VolunteerListStatus } from '@frostlink/shared';
import type { UserHistoryItem, UserRecord } from './user-record.ts';

export interface VolunteerPage {
  items: UserRecord[];
  nextCursor: string | null;
}

export interface UserDirectory {
  /** The user with this sign-in email, or null if they have never signed in. */
  findIdByEmail(email: string): Promise<UserId | null>;
  /** Volunteers who applied in this area, oldest application first (byAreaStatus GSI). */
  listVolunteers(
    areaId: AreaId,
    status: VolunteerListStatus | undefined,
    limit: number,
    cursor: string | undefined,
  ): Promise<VolunteerPage>;
  /** Every item stored next to the profile (application, approvals, decisions, role changes). */
  history(userId: UserId): Promise<UserHistoryItem[]>;
  /** Several profiles at once; missing users are left out. */
  getMany(userIds: UserId[]): Promise<UserRecord[]>;
}
