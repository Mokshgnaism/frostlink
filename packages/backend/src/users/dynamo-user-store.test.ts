import { describe, expect, it } from 'vitest';
import { fromUserItem, toUserItem } from './dynamo-user-store.ts';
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
