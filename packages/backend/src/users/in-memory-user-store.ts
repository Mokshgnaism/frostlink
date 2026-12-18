// In-memory UserStore for tests. Behaves like DynamoUserStore (CODING_GUIDELINES §2, Liskov).
import type { UserId } from '@frostlink/shared';
import type { UserRecord, UserStore } from './user-record.ts';

export class InMemoryUserStore implements UserStore {
  readonly users = new Map<UserId, UserRecord>();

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
}
