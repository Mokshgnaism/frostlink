// In-memory UserStore and UserDirectory for tests. Behaves like DynamoUserStore
// (CODING_GUIDELINES §2, Liskov), including version conflicts and area updates.
import {
  DomainError,
  haversineMetres,
  type AreaId,
  type LatLng,
  type UserId,
  type VolunteerListStatus,
} from '@frostlink/shared';
import type { InMemoryAreaStore } from '../areas/in-memory-area-store.ts';
import { volunteerListKey } from './dynamo-user-store.ts';
import type { ResidentDirectory } from './resident-directory.ts';
import type { UserDirectory, VolunteerPage } from './user-directory.ts';
import {
  FIELDS_WRITTEN_ELSEWHERE,
  type UserChange,
  type UserHistoryItem,
  type UserRecord,
  type UserStore,
} from './user-record.ts';

export class InMemoryUserStore implements UserStore, UserDirectory, ResidentDirectory {
  readonly users = new Map<UserId, UserRecord>();
  readonly historyItems = new Map<UserId, UserHistoryItem[]>();

  constructor(private readonly areaStore?: InMemoryAreaStore) {}

  get(userId: UserId): Promise<UserRecord | null> {
    const user = this.users.get(userId);
    return Promise.resolve(user ? structuredClone(user) : null);
  }

  createIfMissing(record: UserRecord): Promise<UserRecord> {
    const existing = this.users.get(record.userId);
    if (existing) return Promise.resolve(structuredClone(existing));
    this.users.set(record.userId, structuredClone(record));
    return Promise.resolve(structuredClone(record));
  }

  save(change: UserChange): Promise<UserRecord> {
    const stored = this.users.get(change.next.userId);
    if (stored?.version !== change.previous.version) {
      return Promise.reject(new DomainError('CONFLICT', 'Someone else changed this user'));
    }
    for (const area of change.areaManagers ?? []) {
      if (!this.areaStore?.areas.has(area.areaId)) {
        return Promise.reject(new DomainError('AREA_NOT_FOUND', 'No such area'));
      }
    }
    const saved: UserRecord = { ...structuredClone(change.next), version: stored.version + 1 };
    for (const field of FIELDS_WRITTEN_ELSEWHERE) {
      (saved as unknown as Record<string, unknown>)[field] = stored[field];
    }
    this.users.set(saved.userId, saved);
    const history = this.historyItems.get(saved.userId) ?? [];
    history.push(...structuredClone(change.history ?? []));
    this.historyItems.set(saved.userId, history);
    for (const area of change.areaManagers ?? []) {
      const record = this.areaStore?.areas.get(area.areaId);
      if (!record) continue;
      if (area.group === null) {
        record.managers = Object.fromEntries(
          Object.entries(record.managers).filter(([userId]) => userId !== area.userId),
        );
      } else {
        record.managers[area.userId] = area.group;
      }
    }
    return Promise.resolve(structuredClone(saved));
  }

  findIdByEmail(email: string): Promise<UserId | null> {
    const user = [...this.users.values()].find((u) => u.email === email.toLowerCase());
    return Promise.resolve(user?.userId ?? null);
  }

  listVolunteers(
    areaId: AreaId,
    status: VolunteerListStatus | undefined,
    limit: number,
    cursor: string | undefined,
  ): Promise<VolunteerPage> {
    const matching = [...this.users.values()]
      .map((user) => ({ user, key: volunteerListKey(user) }))
      .filter(
        ({ user, key }) =>
          user.applicationAreaId === areaId &&
          key !== null &&
          (!status || key.startsWith(`${status}#`)),
      )
      .sort((a, b) => (a.key ?? '').localeCompare(b.key ?? ''));
    const start = cursor ? Number(cursor) : 0;
    const page = matching.slice(start, start + limit).map(({ user }) => structuredClone(user));
    const nextCursor = start + limit < matching.length ? String(start + limit) : null;
    return Promise.resolve({ items: page, nextCursor });
  }

  history(userId: UserId): Promise<UserHistoryItem[]> {
    return Promise.resolve(structuredClone(this.historyItems.get(userId) ?? []));
  }

  getMany(userIds: UserId[]): Promise<UserRecord[]> {
    return Promise.resolve(
      [...new Set(userIds)].flatMap((id) => {
        const user = this.users.get(id);
        return user ? [structuredClone(user)] : [];
      }),
    );
  }

  residentsNear(point: LatLng, radiusM: number): Promise<UserId[]> {
    return Promise.resolve(
      [...this.users.values()]
        .flatMap((user) =>
          user.home ? [{ userId: user.userId, distance: haversineMetres(point, user.home) }] : [],
        )
        .filter((entry) => entry.distance <= radiusM)
        .sort((a, b) => a.distance - b.distance)
        .map((entry) => entry.userId),
    );
  }
}
