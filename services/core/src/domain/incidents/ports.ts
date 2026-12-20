// Ports of the incident domain (CODING_GUIDELINES §2: small ports per need). Handlers wire the
// DynamoDB and Step Functions adapters; tests wire the in-memory ones.
import type { AreaStore, IncidentStore, VolunteerPool } from '@frostlink/backend';
import type { TimerTask } from '@frostlink/shared';

/** Starts one timer. Scheduling the same task twice is a no-op (design D3). */
export interface TimerScheduler {
  schedule(task: TimerTask, dueAt: Date): Promise<void>;
}

export interface IncidentPorts {
  incidents: IncidentStore;
  volunteers: VolunteerPool;
  areas: AreaStore;
  timers: TimerScheduler;
  /** TIME_SCALE: 1 normally, 60 in demo mode (rule 6). */
  timeScale: number;
}
