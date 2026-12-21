// A small world for the incident tests: one pilot area, a reporter, volunteers on duty at known
// distances, the in-memory stores, and fake timers that fire like the Step Functions timer does.
// Test-only (imported by *.test.ts); build.mjs bundles only handlers, so this never ships.
import {
  InMemoryAreaStore,
  InMemoryIncidentStore,
  InMemoryUserStore,
  InMemoryVolunteerPool,
  newUserRecord,
  type UserRecord,
} from '@frostlink/backend';
import {
  DUTY_CELL_PRECISION,
  dutyCellKey,
  geohashEncode,
  type CreateReportRequest,
  type TimerTask,
} from '@frostlink/shared';
import type { IncidentPorts, TimerScheduler } from './ports.ts';
import { handleTimer } from './timers.ts';

export const T0 = new Date('2026-12-20T18:00:00.000Z');
export const AREA_ID = 'iitism-campus';
export const CENTRE = { lat: 23.8143, lng: 86.4412 };
/** About 1 km of latitude. */
const KM_LAT = 1 / 111.2;

export const REPORTER_ID = '0b0e7c1a-1111-4000-8000-000000000001';

/** A user ID that looks like a real Cognito sub (no RFC 4122 bits, see PROGRESS.md). */
export function volunteerId(n: number): string {
  return `b1839daa-9071-7084-f272-${String(n).padStart(12, '0')}`;
}

export class FakeTimers implements TimerScheduler {
  readonly pending: { task: TimerTask; dueAt: Date; key: string }[] = [];
  readonly fired: TimerTask[] = [];
  private readonly seen = new Set<string>();

  schedule(task: TimerTask, dueAt: Date): Promise<void> {
    // Same task twice is one timer, like a Step Functions execution with the same name.
    const key = JSON.stringify(task);
    if (!this.seen.has(key)) {
      this.seen.add(key);
      this.pending.push({ task, dueAt, key });
    }
    return Promise.resolve();
  }

  kinds(): string[] {
    return this.pending.map((timer) => timer.task.kind);
  }
}

export interface World {
  ports: IncidentPorts;
  users: InMemoryUserStore;
  incidents: InMemoryIncidentStore;
  timers: FakeTimers;
  now: Date;
  /** Moves the clock and fires every timer that is due, in time order, until none are left. */
  advance(ms: number): Promise<void>;
  user(id: string): UserRecord;
}

export function createWorld(timeScale = 60): World {
  const areas = new InMemoryAreaStore([
    { areaId: AREA_ID, name: 'Test campus', centre: CENTRE, radiusM: 15_000, managers: {} },
  ]);
  const users = new InMemoryUserStore(areas);
  const incidents = new InMemoryIncidentStore(users);
  const timers = new FakeTimers();
  const ports: IncidentPorts = {
    incidents,
    volunteers: new InMemoryVolunteerPool(users),
    areas,
    timers,
    timeScale,
  };
  users.users.set(REPORTER_ID, {
    ...newUserRecord(REPORTER_ID, 'test.reporter@example.com', T0),
    displayName: 'Reporter',
  });
  const world: World = {
    ports,
    users,
    incidents,
    timers,
    now: T0,
    async advance(ms) {
      world.now = new Date(world.now.getTime() + ms);
      for (;;) {
        const due = timers.pending
          .filter((timer) => timer.dueAt.getTime() <= world.now.getTime())
          .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime())[0];
        if (!due) return;
        timers.pending.splice(timers.pending.indexOf(due), 1);
        timers.fired.push(due.task);
        await handleTimer(ports, due.task, world.now);
      }
    },
    user(id) {
      const record = users.users.get(id);
      if (!record) throw new Error(`No user ${id}`);
      return structuredClone(record);
    },
  };
  return world;
}

/** Adds an approved volunteer on duty, `km` north of the incident spot. */
export function addVolunteer(
  world: World,
  n: number,
  km: number,
  overrides: Partial<UserRecord> = {},
): string {
  const userId = volunteerId(n);
  world.users.users.set(userId, {
    ...newUserRecord(userId, `test.volunteer${String(n)}@example.com`, T0),
    displayName: `Volunteer ${String(n)}`,
    volunteerStatus: 'APPROVED',
    approvalAreaIds: [AREA_ID],
    approvalJobTypes: ['BLANKETS', 'WARM_CLOTHES', 'FOOD', 'TRANSPORT', 'HAZARD_CHECK'],
    approvedBy: { userId: 'manager', displayName: 'Asha', group: 'NSS unit (test)' },
    approvedAt: '2026-12-01T00:00:00.000Z',
    approvalExpiresAt: '2027-03-01T00:00:00.000Z',
    applicationAreaId: AREA_ID,
    travelKm: 10,
    deliveryPartner: true,
    onDutyUntil: '2026-12-20T23:00:00.000Z',
    // 21 Dec: on-duty volunteers are indexed by their duty base's cell, not by area.
    dutyArea: dutyCellKey(
      geohashEncode({ lat: CENTRE.lat + km * KM_LAT, lng: CENTRE.lng }, DUTY_CELL_PRECISION),
    ),
    dutyBase: { lat: CENTRE.lat + km * KM_LAT, lng: CENTRE.lng },
    ...overrides,
  });
  return userId;
}

export function helpReport(overrides: Partial<CreateReportRequest> = {}): CreateReportRequest {
  return {
    type: 'HELP',
    category: 'BLANKETS',
    quantity: 4,
    people: 2,
    needBy: '2026-12-21T02:00:00.000Z',
    sensitive: 'NO',
    reporterStaying: true,
    location: { point: CENTRE, accuracyM: 12, source: 'GPS', landmark: 'Near the auto stand' },
    ...overrides,
  } as CreateReportRequest;
}

export const MINUTE_AT_SCALE_60 = 1000;
