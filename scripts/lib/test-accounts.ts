// Test accounts created by scripts/seed.ts and used by scripts/scenarios (design §10).
// All emails are @example.com: no real people (CLAUDE.md rule 10). Owner: P1.
import type { JobType } from '@frostlink/shared';

export const PILOT_AREA = {
  areaId: 'iitism-campus',
  name: 'IIT (ISM) campus',
  // Public centre of the campus, used only as the area's circle; not anyone's location.
  centre: { lat: 23.8143, lng: 86.4412 },
  radiusM: 1500,
} as const;

export const TEST_MANAGER_GROUP = 'NSS unit (test)';

export type TestRole = 'ADMIN' | 'MANAGER' | 'APPROVED' | 'TRUSTED' | 'APPLICANT' | 'MEMBER';

export interface TestAccount {
  key: string;
  email: string;
  displayName: string;
  role: TestRole;
  jobTypes: JobType[];
}

const ALL_JOBS: JobType[] = ['BLANKETS', 'WARM_CLOTHES', 'FOOD', 'TRANSPORT', 'HAZARD_CHECK'];

export const TEST_ACCOUNTS: TestAccount[] = [
  {
    key: 'admin',
    email: 'test.admin@example.com',
    displayName: 'Test Admin',
    role: 'ADMIN',
    jobTypes: [],
  },
  {
    key: 'manager1',
    email: 'test.manager1@example.com',
    displayName: 'Asha',
    role: 'MANAGER',
    jobTypes: [],
  },
  {
    key: 'manager2',
    email: 'test.manager2@example.com',
    displayName: 'Kiran',
    role: 'MANAGER',
    jobTypes: [],
  },
  {
    key: 'volunteer1',
    email: 'test.volunteer1@example.com',
    displayName: 'Ravi',
    role: 'APPROVED',
    jobTypes: ALL_JOBS,
  },
  {
    key: 'volunteer2',
    email: 'test.volunteer2@example.com',
    displayName: 'Meera',
    role: 'APPROVED',
    jobTypes: ALL_JOBS,
  },
  {
    key: 'volunteer3',
    email: 'test.volunteer3@example.com',
    displayName: 'Arjun',
    role: 'APPROVED',
    jobTypes: ALL_JOBS,
  },
  {
    key: 'volunteer4',
    email: 'test.volunteer4@example.com',
    displayName: 'Sana',
    role: 'APPROVED',
    jobTypes: ALL_JOBS,
  },
  {
    key: 'volunteer5',
    email: 'test.volunteer5@example.com',
    displayName: 'Dev',
    role: 'TRUSTED',
    jobTypes: ALL_JOBS,
  },
  {
    key: 'applicant',
    email: 'test.applicant@example.com',
    displayName: 'Nikhil',
    role: 'APPLICANT',
    jobTypes: ['FOOD'],
  },
  {
    key: 'reporter',
    email: 'test.reporter@example.com',
    displayName: 'Priya',
    role: 'MEMBER',
    jobTypes: [],
  },
];

/** SSM SecureString holding the one password every test account uses (dev only). */
export function testPasswordParameter(stage: string): string {
  return `/frostlink/${stage}/test-account-password`;
}
