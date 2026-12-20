// Changing the login phone and email (21 Dec).
import { newUserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import { changePhone, syncedEmail, type AccountDirectory } from './account.ts';

const user = newUserRecord('user-1', 'old@example.com', new Date('2026-12-21T10:00:00Z'));

function directory(owners: Record<string, string>) {
  const set: { username: string; phone: string }[] = [];
  const result: AccountDirectory = {
    usernameForPhone: (phone) => Promise.resolve(owners[phone] ?? null),
    setPhone: (username, phone) => {
      set.push({ username, phone });
      return Promise.resolve();
    },
  };
  return { result, set };
}

describe('account changes', () => {
  it('a phone number belongs to one account', async () => {
    const { result, set } = directory({
      '+919876543210': 'someone-else',
      '+911111111111': 'user-1',
    });
    await expect(changePhone(result, user, '+919876543210')).rejects.toMatchObject({
      code: 'PHONE_TAKEN',
    });
    await changePhone(result, user, '+911111111111'); // already theirs
    await changePhone(result, user, '+912222222222');
    expect(set.map((item) => item.phone)).toEqual(['+911111111111', '+912222222222']);
  });

  it('copies the verified email from the token, and only when it changed', () => {
    expect(syncedEmail(user, 'old@example.com')).toBe(user);
    expect(syncedEmail(user, 'New@Example.com').email).toBe('new@example.com');
  });
});
