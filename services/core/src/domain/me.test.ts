import { newUserRecord, type UserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import { toMe } from './me.ts';

const NOW = new Date('2026-12-19T10:00:00Z');
const USER_ID = '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13';

function approvedVolunteer(overrides: Partial<UserRecord> = {}): UserRecord {
  return {
    ...newUserRecord(USER_ID, 'test.volunteer@example.com', NOW),
    displayName: 'Ravi',
    volunteerStatus: 'APPROVED',
    applicationAreaId: 'iitism-campus',
    applicationSubmittedAt: '2026-12-19T04:00:00Z',
    approvalAreaIds: ['iitism-campus'],
    approvalJobTypes: ['BLANKETS'],
    approvedBy: { userId: 'm1', displayName: 'Asha', group: 'NSS unit' },
    approvedAt: '2026-12-19T06:00:00Z',
    approvalExpiresAt: '2027-03-19T06:00:00Z',
    ...overrides,
  };
}

describe('toMe', () => {
  it('shows a new member with no volunteer section', () => {
    const me = toMe(newUserRecord(USER_ID, 'test.reporter@example.com', NOW), NOW);
    expect(me.role).toBe('MEMBER');
    expect(me.volunteer).toBeNull();
  });

  it('shows an approved volunteer with their approval', () => {
    const me = toMe(approvedVolunteer(), NOW);
    expect(me.volunteer?.status).toBe('APPROVED');
    expect(me.volunteer?.approval?.approvedBy.group).toBe('NSS unit');
  });

  it('TRU-9: an expired approval shows as APPLICANT with no approval', () => {
    const me = toMe(approvedVolunteer({ approvalExpiresAt: '2026-12-01T00:00:00Z' }), NOW);
    expect(me.volunteer?.status).toBe('APPLICANT');
    expect(me.volunteer?.approval).toBeNull();
  });

  it('VOL-2: duty that has run out shows as off duty, with no base', () => {
    const me = toMe(
      approvedVolunteer({
        onDutyUntil: '2026-12-19T09:00:00Z',
        dutyBase: { lat: 23.8, lng: 86.4 },
      }),
      NOW,
    );
    expect(me.volunteer?.duty).toEqual({ onDuty: false, until: null, base: null });
  });

  it('VOL-2: current duty shows its end time and base', () => {
    const me = toMe(
      approvedVolunteer({
        onDutyUntil: '2026-12-19T14:00:00Z',
        dutyBase: { lat: 23.8, lng: 86.4 },
      }),
      NOW,
    );
    expect(me.volunteer?.duty.onDuty).toBe(true);
    expect(me.volunteer?.duty.base).toEqual({ lat: 23.8, lng: 86.4 });
  });
});
