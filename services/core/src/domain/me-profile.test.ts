// Profile fields (21 Dec): full name, addresses, a profile photo this person uploaded, verified.
import { newUserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import { toMe, updateMe } from './me.ts';

const NOW = new Date('2026-12-21T10:00:00Z');
const user = newUserRecord('user-1', 'test.member@example.com', NOW);

describe('profile', () => {
  it('saves the full name and addresses, and an empty address clears it', () => {
    const next = updateMe(
      user,
      { fullName: 'Asha Kumari', permanentAddress: 'Village X, Bihar', currentAddress: 'Hostel 4' },
      [],
      NOW,
    );
    expect(toMe(next, NOW)).toMatchObject({
      fullName: 'Asha Kumari',
      permanentAddress: 'Village X, Bihar',
      currentAddress: 'Hostel 4',
      verified: false,
    });
    expect(updateMe(next, { currentAddress: '' }, [], NOW).currentAddress).toBeNull();
  });

  it('only takes a photo uploaded under this person’s own key', () => {
    expect(() => updateMe(user, { photoKey: 'profile/someone-else/x.jpg' }, [], NOW)).toThrow();
    const own = updateMe(user, { photoKey: 'profile/user-1/x.jpg' }, [], NOW);
    expect(own.photoKey).toBe('profile/user-1/x.jpg');
  });

  it('is verified only with a government ID seen through DigiLocker', () => {
    expect(toMe({ ...user, volunteerStatus: 'APPROVED' }, NOW).verified).toBe(false);
    const identity = {
      method: 'DIGILOCKER' as const,
      documents: ['PAN' as const],
      verifiedAt: NOW.toISOString(),
      name: 'Asha Kumari',
    };
    expect(toMe({ ...user, identity }, NOW)).toMatchObject({
      verified: true,
      identity: { verified: true, documents: ['PAN'] },
    });
  });
});
