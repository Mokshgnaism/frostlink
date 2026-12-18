import { describe, expect, it } from 'vitest';
import { fromUserItem, profileUpdate, toUserItem, volunteerListKey } from './dynamo-user-store.ts';
import { newUserRecord } from './user-record.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const USER_ID = '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13';

describe('Users table item mapping', () => {
  it('leaves null GSI keys out, so DynamoDB accepts a new profile', () => {
    const item = toUserItem(newUserRecord(USER_ID, 'Test.Reporter@Example.com', NOW));
    expect(item).toMatchObject({
      pk: `USER#${USER_ID}`,
      sk: 'PROFILE',
      email: 'test.reporter@example.com',
    });
    expect(item).not.toHaveProperty('applicationAreaId');
    expect(item).not.toHaveProperty('onDutyUntil');
    expect(Object.values(item)).not.toContain(null);
  });

  it('VOL-2: an off-duty volunteer has no onDutyUntil, so is not in byAreaDuty', () => {
    const item = toUserItem({ ...newUserRecord(USER_ID, 'v@example.com', NOW), onDutyUntil: null });
    expect(item).not.toHaveProperty('onDutyUntil');
  });

  it('round-trips a record, restoring left-out fields as null', () => {
    const record = newUserRecord(USER_ID, 'test.reporter@example.com', NOW);
    expect(fromUserItem(toUserItem(record))).toEqual(record);
  });
});

describe('profileUpdate', () => {
  it('never writes fields other sections own, and checks the version read earlier', () => {
    const previous = { ...newUserRecord(USER_ID, 'v@example.com', NOW), version: 4 };
    const next = { ...previous, displayName: 'Ravi', activeIncidentId: 'X', openReports: 9 };
    const update = profileUpdate('users', { previous, next }).Update as {
      UpdateExpression: string;
      ConditionExpression: string;
      ExpressionAttributeValues: Record<string, unknown>;
    };
    expect(update.UpdateExpression).toContain('#displayName = :displayName');
    expect(update.UpdateExpression).not.toContain('activeIncidentId');
    expect(update.UpdateExpression).not.toContain('openReports');
    expect(update.UpdateExpression).not.toContain('confirmedJobs');
    expect(update.ConditionExpression).toBe('#version = :expected');
    expect(update.ExpressionAttributeValues).toMatchObject({ ':expected': 4, ':next': 5 });
  });

  it('removes null fields, so leaving duty takes the user out of byAreaDuty', () => {
    const previous = {
      ...newUserRecord(USER_ID, 'v@example.com', NOW),
      onDutyUntil: '2026-12-19T14:00:00Z',
      dutyArea: 'iitism-campus',
    };
    const next = { ...previous, onDutyUntil: null, dutyArea: null };
    const update = profileUpdate('users', { previous, next }).Update as {
      UpdateExpression: string;
    };
    expect(update.UpdateExpression).toMatch(/REMOVE .*#onDutyUntil/);
    expect(update.UpdateExpression).toMatch(/REMOVE .*#dutyArea/);
  });
});

describe('volunteerListKey', () => {
  it('puts suspended volunteers under SUSPENDED and leaves non-applicants out', () => {
    const base = newUserRecord(USER_ID, 'v@example.com', NOW);
    expect(volunteerListKey(base)).toBeNull();
    const applicant = {
      ...base,
      volunteerStatus: 'APPLICANT' as const,
      applicationAreaId: 'iitism-campus',
      applicationSubmittedAt: '2026-12-19T04:00:00Z',
    };
    expect(volunteerListKey(applicant)).toBe('APPLICANT#2026-12-19T04:00:00Z');
    expect(volunteerListKey({ ...applicant, volunteerStatus: 'APPROVED', suspended: true })).toBe(
      'SUSPENDED#2026-12-19T04:00:00Z',
    );
  });
});

describe('homeCell', () => {
  it('HOM-1: only users with a home are in byHomeCell', () => {
    const base = newUserRecord(USER_ID, 'v@example.com', NOW);
    expect(toUserItem(base)).not.toHaveProperty('homeCell');
    const item = toUserItem({ ...base, home: { lat: 23.814, lng: 86.441 } });
    expect(item.homeCell).toMatch(/^[0-9b-hjkmnp-z]{5}$/);
  });
});
