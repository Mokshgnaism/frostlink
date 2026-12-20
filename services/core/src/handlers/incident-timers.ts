// Invoked by the TimerStateMachine when a timer is due (design §6.4–§6.6, rule 5).
// Every handler re-reads the incident and changes nothing if the timer is stale, so replays and
// late timers are harmless. Errors are thrown so Step Functions retries.
import { TimerTaskSchema } from '@frostlink/shared';
import { incidentPorts } from '../adapters/incident-wiring.ts';
import { logger } from '../adapters/wiring.ts';
import { handleTimer } from '../domain/incidents/timers.ts';

export async function handler(event: unknown): Promise<{ handled: string }> {
  const task = TimerTaskSchema.parse(event);
  // IDs and kinds only; never a location (rule 2).
  logger.info('timer due', { kind: task.kind, incidentId: task.incidentId });
  await handleTimer(incidentPorts, task, new Date());
  return { handled: task.kind };
}
