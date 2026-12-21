import { newUserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import { FRESH_SIGN_IN_MS, setMyPassword, type PasswordSetter } from './password.ts';

const NOW = new Date('2026-12-21T10:00:00Z');
const user = newUserRecord('user-1', 'test.member@example.com', NOW);

function recorder() {
  const calls: { email: string; password: string }[] = [];
  const passwords: PasswordSetter = {
    set: (email, password) => {
      calls.push({ email, password });
      return Promise.resolve();
    },
  };
  return { calls, passwords };
}

describe('setting a password after an email-code sign-in', () => {
  it('sets it right after signing in', async () => {
    const { calls, passwords } = recorder();
    const signedInAt = new Date(NOW.getTime() - 60_000);
    await setMyPassword(passwords, user, { password: 'Winter2026Help' }, signedInAt, NOW);
    expect(calls).toEqual([{ email: 'test.member@example.com', password: 'Winter2026Help' }]);
  });

  it('refuses once the sign-in is older than 15 minutes', async () => {
    const { calls, passwords } = recorder();
    const signedInAt = new Date(NOW.getTime() - FRESH_SIGN_IN_MS - 1000);
    await expect(
      setMyPassword(passwords, user, { password: 'Winter2026Help' }, signedInAt, NOW),
    ).rejects.toMatchObject({ code: 'SIGN_IN_AGAIN' });
    expect(calls).toHaveLength(0);
  });

  it('refuses when the sign-in time is unknown', async () => {
    const { passwords } = recorder();
    await expect(
      setMyPassword(passwords, user, { password: 'Winter2026Help' }, null, NOW),
    ).rejects.toMatchObject({ code: 'SIGN_IN_AGAIN' });
  });
});
