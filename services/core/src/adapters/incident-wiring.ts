// Builds the incident adapters once per Lambda container (owner: P3, see docs/plans/incident-engine.md).
// Kept apart from wiring.ts (P1) so the incident engine adds files instead of editing P1's.
//
// SecureLocations and AccessLog table names are only set (in template.yaml) on the functions
// allowed to touch them: reports (write the point), location (read it, write the log). IAM is the
// real fence (design §7); a missing name here makes any other function fail closed.
import type { TrackingPorts } from '../domain/incidents/tracking.ts';
import { DynamoIncidentStore, DynamoVolunteerPool } from '@frostlink/backend';
import type { LocationPorts } from '../domain/incidents/location.ts';
import type { ManagerPorts } from '../domain/incidents/manager.ts';
import type { IncidentPorts } from '../domain/incidents/ports.ts';
import { StepFunctionsTimerScheduler } from './step-functions-timers.ts';
import { areaStore, userStore } from './wiring.ts';

const usersTable = process.env.USERS_TABLE ?? '';

/** TIME_SCALE (rule 6): 60 in demo mode, 1 for real time. Anything invalid falls back to 1. */
function readTimeScale(): number {
  const parsed = Number(process.env.TIME_SCALE ?? '1');
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

const secureLocations = process.env.SECURE_LOCATIONS_TABLE;
const accessLog = process.env.ACCESS_LOG_TABLE;

export const incidentStore = new DynamoIncidentStore({
  incidents: process.env.INCIDENTS_TABLE ?? '',
  events: process.env.EVENTS_TABLE ?? '',
  users: usersTable,
  ...(secureLocations ? { secureLocations } : {}),
  ...(accessLog ? { accessLog } : {}),
});

export const incidentPorts: IncidentPorts = {
  incidents: incidentStore,
  volunteers: new DynamoVolunteerPool(usersTable),
  areas: areaStore,
  timers: new StepFunctionsTimerScheduler(process.env.TIMER_STATE_MACHINE_ARN ?? ''),
  timeScale: readTimeScale(),
};

export const managerPorts: ManagerPorts = { ...incidentPorts, directory: userStore };

export const locationPorts: LocationPorts = {
  incidents: incidentStore,
  locations: incidentStore,
  accessLog: incidentStore,
};

/** Live tracking (21 Dec) lives in the location function too: it needs the destination. */
export const trackingPorts: TrackingPorts = { ...locationPorts, live: incidentStore };
