import { describe, expect, it } from 'vitest';
import { dueTimestamp, executionName } from './step-functions-timers.ts';

const INCIDENT = '01JFQ7X3K9M2V8R6T4N0B5C1DE';
const ATTEMPT = '01JFR0000000000000000000AA';

describe('Step Functions timers', () => {
  it('names an execution after its task, so the same task is scheduled once', () => {
    expect(executionName({ kind: 'SEARCH_WAVE', incidentId: INCIDENT, episode: 2, wave: 3 })).toBe(
      `wave-${INCIDENT}-e2-w3`,
    );
    const longest = executionName({
      kind: 'CHECK_IN_EXPIRE',
      incidentId: INCIDENT,
      userId: 'b1839daa-9071-7084-f272-a35caef94a02',
      attemptId: ATTEMPT,
      checkInSeq: 12,
    });
    expect(longest).toBe(`silent-${INCIDENT}-${ATTEMPT}-s12`);
    expect(longest.length).toBeLessThanOrEqual(80);
    expect(longest).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('writes due times without milliseconds, rounded up so a timer never fires early', () => {
    expect(dueTimestamp(new Date('2026-12-20T18:00:15.001Z'))).toBe('2026-12-20T18:00:16Z');
    expect(dueTimestamp(new Date('2026-12-20T18:00:15.000Z'))).toBe('2026-12-20T18:00:15Z');
  });
});
