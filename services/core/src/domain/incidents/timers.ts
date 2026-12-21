// Every timer kind and the one use case it runs (CODING_GUIDELINES §2, open/closed: a new
// deadline is a new row). Each handler re-reads the incident, so a late or repeated timer
// changes nothing (rule 5).
import type { TimerKind, TimerTask } from '@frostlink/shared';
import { escalateAtNeedBy, resolveUnconfirmed } from './outcome.ts';
import { askForCheckIn, expireSilentPlace, expireUnstartedPlace } from './places.ts';
import type { IncidentPorts } from './ports.ts';
import { escalateIfUnfilled, runSearchWave } from './search.ts';

type TimerHandler = (ports: IncidentPorts, task: TimerTask, now: Date) => Promise<unknown>;

export const TIMER_HANDLERS: Readonly<Record<TimerKind, TimerHandler>> = {
  SEARCH_WAVE: runSearchWave,
  ESCALATE_IF_UNFILLED: escalateIfUnfilled,
  START_DEADLINE: expireUnstartedPlace,
  CHECK_IN_DUE: askForCheckIn,
  CHECK_IN_EXPIRE: expireSilentPlace,
  NEED_BY: escalateAtNeedBy,
  CONFIRM_TIMEOUT: resolveUnconfirmed,
  // Handled by the rewards domain (handlers/incident-timers.ts routes it there first).
  PROOF_AUTO_APPROVE: () => Promise.resolve(),
};

/** Runs the timer's handler. */
export async function handleTimer(ports: IncidentPorts, task: TimerTask, now: Date): Promise<void> {
  await TIMER_HANDLERS[task.kind](ports, task, now);
}
