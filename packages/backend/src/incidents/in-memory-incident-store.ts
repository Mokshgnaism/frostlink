// In-memory IncidentStore for tests. Behaves like DynamoIncidentStore (Liskov): the same version
// and state guard on META, the same user conditions, the same errors, all-or-nothing writes.
import { DomainError, type Page, type Ulid } from '@frostlink/shared';
import type { InMemoryUserStore } from '../users/in-memory-user-store.ts';
import type { UserRecord } from '../users/user-record.ts';
import type {
  AccessLogWriter,
  IncidentAggregate,
  IncidentChange,
  IncidentEventRecord,
  IncidentListOptions,
  IncidentStore,
  LivePositionRecord,
  LivePositionStore,
  NewIncident,
  SecureLocationReader,
  SecureLocationRecord,
  UserLinkChange,
} from './incident-store.ts';

export class InMemoryIncidentStore
  implements IncidentStore, SecureLocationReader, AccessLogWriter, LivePositionStore
{
  readonly incidents = new Map<Ulid, IncidentAggregate>();
  readonly livePositions = new Map<string, LivePositionRecord>();
  readonly events: IncidentEventRecord[] = [];
  readonly locations = new Map<Ulid, SecureLocationRecord>();
  readonly accessLog: Parameters<AccessLogWriter['logAccess']>[0][] = [];
  /** Number of apply() calls refused with CONFLICT; tests use it to see retries happen. */
  conflicts = 0;

  constructor(private readonly users: InMemoryUserStore) {}

  get(incidentId: Ulid): Promise<IncidentAggregate | null> {
    const aggregate = this.incidents.get(incidentId);
    return Promise.resolve(aggregate ? structuredClone(aggregate) : null);
  }

  create(input: NewIncident): Promise<void> {
    if (this.incidents.has(input.incident.incidentId)) {
      return Promise.reject(new DomainError('CONFLICT', 'Incident already exists'));
    }
    const nextUsers = this.applyUserLinks([input.reporter]);
    if (nextUsers instanceof DomainError) return Promise.reject(nextUsers);
    this.commitUsers(nextUsers);
    this.incidents.set(input.incident.incidentId, {
      incident: structuredClone(input.incident),
      places: [],
      offers: [],
    });
    this.locations.set(input.incident.incidentId, structuredClone(input.location));
    this.events.push(structuredClone(input.event));
    return Promise.resolve();
  }

  apply(change: IncidentChange): Promise<void> {
    const stored = this.incidents.get(change.next.incidentId);
    if (
      !stored ||
      stored.incident.state !== change.expected.state ||
      stored.incident.version !== change.expected.version
    ) {
      this.conflicts += 1;
      return Promise.reject(new DomainError('CONFLICT', 'The incident changed; read it again'));
    }
    const nextUsers = this.applyUserLinks(change.users ?? []);
    if (nextUsers instanceof DomainError) return Promise.reject(nextUsers);

    // Everything checked: commit all of it, as one transaction would.
    this.commitUsers(nextUsers);
    const places = new Map(stored.places.map((place) => [place.userId, place]));
    for (const place of change.places ?? []) places.set(place.userId, structuredClone(place));
    const offers = new Map(stored.offers.map((offer) => [offer.userId, offer]));
    for (const offer of change.offers ?? []) offers.set(offer.userId, structuredClone(offer));
    this.incidents.set(change.next.incidentId, {
      incident: { ...structuredClone(change.next), version: change.expected.version + 1 },
      places: [...places.values()],
      offers: [...offers.values()],
    });
    this.events.push(structuredClone(change.event));
    return Promise.resolve();
  }

  list(options: IncidentListOptions): Promise<Page<IncidentAggregate>> {
    const all = [...this.incidents.values()].filter((aggregate) => {
      const { incident } = aggregate;
      if (options.state && incident.state !== options.state) return false;
      if (options.type && incident.type !== options.type) return false;
      if (options.category && incident.category !== options.category) return false;
      switch (options.view) {
        case 'MINE':
          return incident.reporterId === options.userId;
        case 'OFFERS':
          return aggregate.offers.some((offer) => offer.userId === options.userId);
        case 'AREA':
          return options.areaIds.includes(incident.areaId);
      }
    });
    all.sort((a, b) => (a.incident.updatedAt < b.incident.updatedAt ? 1 : -1));
    return Promise.resolve({
      items: structuredClone(all.slice(0, options.limit)),
      nextCursor: null,
    });
  }

  timeline(incidentId: Ulid): Promise<IncidentEventRecord[]> {
    return Promise.resolve(
      structuredClone(this.events.filter((event) => event.incidentId === incidentId)).sort(
        // By time, then write order (stable sort): ULIDs made in the same millisecond are random
        // in their tail, and tests freeze the clock.
        (a, b) => a.at.localeCompare(b.at),
      ),
    );
  }

  getLocation(incidentId: Ulid): Promise<SecureLocationRecord | null> {
    return Promise.resolve(structuredClone(this.locations.get(incidentId) ?? null));
  }

  logAccess(entry: Parameters<AccessLogWriter['logAccess']>[0]): Promise<void> {
    this.accessLog.push(structuredClone(entry));
    return Promise.resolve();
  }

  putLivePosition(record: LivePositionRecord): Promise<void> {
    this.livePositions.set(`${record.incidentId}#${record.userId}`, structuredClone(record));
    return Promise.resolve();
  }

  getLivePosition(incidentId: Ulid, userId: string): Promise<LivePositionRecord | null> {
    return Promise.resolve(
      structuredClone(this.livePositions.get(`${incidentId}#${userId}`) ?? null),
    );
  }

  /** Works out the users' next records, or the error a failed condition would give. */
  private applyUserLinks(links: UserLinkChange[]): Map<string, UserRecord> | DomainError {
    const next = new Map<string, UserRecord>();
    for (const link of links) {
      const current = next.get(link.userId) ?? this.users.users.get(link.userId);
      if (!current) return new DomainError('USER_NOT_FOUND', 'No such user');
      const user = structuredClone(current);
      switch (link.op) {
        case 'TAKE_PLACE':
          if (
            user.activeIncidentId !== null ||
            user.suspended ||
            user.approvalExpiresAt === null ||
            user.approvalExpiresAt <= link.now
          ) {
            return new DomainError('ALREADY_ACTIVE', 'This volunteer cannot take a place now');
          }
          user.activeIncidentId = link.incidentId;
          break;
        case 'FREE_PLACE':
          if (user.activeIncidentId !== null && user.activeIncidentId !== link.incidentId) {
            return new DomainError('CONFLICT', 'The volunteer is active on another incident');
          }
          user.activeIncidentId = null;
          break;
        case 'OPEN_REPORT':
          if (link.limit !== null && user.openReports >= link.limit) {
            return new DomainError('TOO_MANY_OPEN_REPORTS', 'Too many open reports');
          }
          user.openReports += 1;
          break;
        case 'CLOSE_REPORT':
          user.openReports -= 1;
          user.coins += link.coins ?? 0;
          break;
        case 'CONFIRM_JOB':
          user.confirmedJobs += 1;
          user.coins += link.coins ?? 0;
          if (link.rating !== undefined) {
            user.ratingSum += link.rating;
            user.ratingCount += 1;
          }
          break;
      }
      next.set(link.userId, user);
    }
    return next;
  }

  private commitUsers(next: Map<string, UserRecord>): void {
    for (const user of next.values()) this.users.users.set(user.userId, user);
  }
}
