import { describe, expect, it } from 'vitest';
import { DomainError } from './errors.ts';
import {
  ManagerChangeRequestSchema,
  UpdateMeRequestSchema,
  VolunteerApplicationRequestSchema,
  VolunteerDecisionRequestSchema,
  VolunteerParamsSchema,
} from './users.ts';

const validApproval = {
  action: 'APPROVE',
  meetingMode: 'VIDEO_CALL',
  idTypeChecked: 'COLLEGE_ID',
  reference: { name: 'Prof. Sharma', relation: 'Faculty advisor' },
  areaIds: ['iitism-campus'],
  jobTypes: ['BLANKETS', 'FOOD'],
  reason: 'Met on video, college ID checked',
};

describe('VolunteerDecisionRequestSchema', () => {
  it('TRU-3: accepts an approval with every required field', () => {
    expect(VolunteerDecisionRequestSchema.safeParse(validApproval).success).toBe(true);
  });

  it.each(['meetingMode', 'idTypeChecked', 'reference', 'areaIds', 'jobTypes', 'reason'])(
    'TRU-3: refuses an approval without %s, naming the field',
    (field) => {
      const body = Object.fromEntries(
        Object.entries(validApproval).filter(([key]) => key !== field),
      );
      const result = VolunteerDecisionRequestSchema.safeParse(body);
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]?.path[0]).toBe(field);
    },
  );

  it('TRU-3: refuses an ID number in place of the ID type', () => {
    const result = VolunteerDecisionRequestSchema.safeParse({
      ...validApproval,
      idTypeChecked: '1234-5678-9012',
    });
    expect(result.success).toBe(false);
  });

  it('refuses unknown fields such as an ID number', () => {
    const result = VolunteerDecisionRequestSchema.safeParse({
      ...validApproval,
      idNumber: '1234',
    });
    expect(result.success).toBe(false);
  });

  it('MAN-3: every decision needs a reason', () => {
    expect(VolunteerDecisionRequestSchema.safeParse({ action: 'SUSPEND' }).success).toBe(false);
    expect(
      VolunteerDecisionRequestSchema.safeParse({ action: 'SUSPEND', reason: 'Complaint upheld' })
        .success,
    ).toBe(true);
  });
});

describe('UpdateMeRequestSchema', () => {
  it('VOL-2: going on duty needs a base location', () => {
    expect(UpdateMeRequestSchema.safeParse({ duty: { onDuty: true } }).success).toBe(false);
    expect(
      UpdateMeRequestSchema.safeParse({ duty: { onDuty: true, base: { lat: 23.81, lng: 86.44 } } })
        .success,
    ).toBe(true);
    expect(UpdateMeRequestSchema.safeParse({ duty: { onDuty: false } }).success).toBe(true);
  });

  it('VOL-1: travel limit is a whole number from 1 to 10 km', () => {
    expect(UpdateMeRequestSchema.safeParse({ preferences: { travelKm: 0 } }).success).toBe(false);
    expect(UpdateMeRequestSchema.safeParse({ preferences: { travelKm: 11 } }).success).toBe(false);
    expect(UpdateMeRequestSchema.safeParse({ preferences: { travelKm: 2.5 } }).success).toBe(false);
    expect(UpdateMeRequestSchema.safeParse({ preferences: { travelKm: 5 } }).success).toBe(true);
  });
});

describe('VolunteerApplicationRequestSchema', () => {
  const application = {
    fullName: 'Ravi Kumar',
    displayName: 'Ravi',
    photoKey: 'profile/abc.jpg',
    organisation: 'NSS unit',
    areaId: 'iitism-campus',
    helpOffered: ['BLANKETS'],
    ageConfirmed18Plus: true,
    safetyRulesAccepted: true,
    safetyRulesVersion: '2026-12-18',
  };

  it('accepts a complete application', () => {
    expect(VolunteerApplicationRequestSchema.safeParse(application).success).toBe(true);
  });

  it('requires the 18+ confirmation and the safety rules', () => {
    expect(
      VolunteerApplicationRequestSchema.safeParse({ ...application, ageConfirmed18Plus: false })
        .success,
    ).toBe(false);
    expect(
      VolunteerApplicationRequestSchema.safeParse({ ...application, safetyRulesAccepted: false })
        .success,
    ).toBe(false);
  });
});

describe('ManagerChangeRequestSchema', () => {
  it('appoints by email and removes by user ID', () => {
    expect(
      ManagerChangeRequestSchema.safeParse({
        action: 'APPOINT',
        email: 'test.manager@example.com',
        group: 'NSS unit',
        areaIds: ['iitism-campus'],
        reason: 'Partner group lead',
      }).success,
    ).toBe(true);
    expect(
      ManagerChangeRequestSchema.safeParse({
        action: 'REMOVE',
        userId: '5f1c2a9e-3b7d-4c11-9a0e-2d6f8b4c7e13',
        reason: 'Left the group',
      }).success,
    ).toBe(true);
  });
});

describe('DomainError', () => {
  it('carries the HTTP status for its code', () => {
    const error = new DomainError('CANNOT_DECIDE_OWN_APPLICATION', 'no', { field: 'userId' });
    expect(error.status).toBe(403);
    expect(error.field).toBe('userId');
  });
});

describe('user IDs', () => {
  it('accepts a real Cognito sub, which is not an RFC 4122 UUID', () => {
    expect(
      VolunteerParamsSchema.safeParse({ userId: 'b1839daa-9071-7084-f272-a35caef94a02' }).success,
    ).toBe(true);
    expect(VolunteerParamsSchema.safeParse({ userId: 'not-a-user' }).success).toBe(false);
  });
});
