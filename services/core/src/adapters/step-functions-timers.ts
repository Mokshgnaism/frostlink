// TimerScheduler on Step Functions (plan D3): one execution of the `timer` state machine per
// deadline. The state machine waits until `dueAt` (second precision), then invokes
// incident-timers with the task. The execution name is built from the task, so scheduling the
// same task twice starts nothing new: Step Functions refuses a second execution with that name.
import { ExecutionAlreadyExists, SFNClient, StartExecutionCommand } from '@aws-sdk/client-sfn';
import type { TimerKind, TimerTask } from '@frostlink/shared';
import type { TimerScheduler } from '../domain/incidents/ports.ts';

const SHORT_KIND: Readonly<Record<TimerKind, string>> = {
  SEARCH_WAVE: 'wave',
  ESCALATE_IF_UNFILLED: 'escalate',
  START_DEADLINE: 'start',
  CHECK_IN_DUE: 'checkin',
  CHECK_IN_EXPIRE: 'silent',
  NEED_BY: 'needby',
  CONFIRM_TIMEOUT: 'confirm',
  PROOF_AUTO_APPROVE: 'proof',
};

/** A unique, readable execution name of at most 80 characters, e.g. `start-01JF…-01JG…`. */
export function executionName(task: TimerTask): string {
  const parts = [SHORT_KIND[task.kind], task.incidentId];
  if (task.episode !== undefined) parts.push(`e${String(task.episode)}`);
  if (task.wave !== undefined) parts.push(`w${String(task.wave)}`);
  if (task.attemptId !== undefined) parts.push(task.attemptId);
  if (task.checkInSeq !== undefined) parts.push(`s${String(task.checkInSeq)}`);
  // One delivery video per partner per incident: `proof-<incident>-<user>` (69 characters).
  if (task.kind === 'PROOF_AUTO_APPROVE' && task.userId) parts.push(task.userId);
  return parts.join('-').slice(0, 80);
}

/** Step Functions wants RFC 3339 without milliseconds; round up so a timer never fires early. */
export function dueTimestamp(dueAt: Date): string {
  const seconds = Math.ceil(dueAt.getTime() / 1000);
  return new Date(seconds * 1000).toISOString().replace('.000Z', 'Z');
}

export class StepFunctionsTimerScheduler implements TimerScheduler {
  constructor(
    private readonly stateMachineArn: string,
    private readonly client: SFNClient = new SFNClient({}),
  ) {}

  async schedule(task: TimerTask, dueAt: Date): Promise<void> {
    try {
      await this.client.send(
        new StartExecutionCommand({
          stateMachineArn: this.stateMachineArn,
          name: executionName(task),
          input: JSON.stringify({ dueAt: dueTimestamp(dueAt), task }),
        }),
      );
    } catch (error) {
      if (error instanceof ExecutionAlreadyExists) return; // already scheduled: idempotent
      throw error;
    }
  }
}
