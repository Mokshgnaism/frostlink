// DigiLocker verification (21 Dec).
import { FakeDigiLocker, InMemoryIdentityStore, newUserRecord } from '@frostlink/backend';
import { describe, expect, it } from 'vitest';
import {
  completeVerification,
  governmentIds,
  startVerification,
  type IdentityPorts,
} from './identity.ts';

const NOW = new Date('2026-12-21T10:00:00Z');
const SETTINGS = {
  clientId: 'client',
  clientSecret: 'secret',
  redirectUri: 'https://app.test/verify/digilocker',
  baseUrl: 'https://digilocker.test/public',
};
const user = newUserRecord('user-1', 'a@example.com', NOW);

function ports(docTypes: string[], eaadhaar = false, configured = true) {
  const store = new InMemoryIdentityStore();
  const result: IdentityPorts = {
    provider: new FakeDigiLocker(
      configured ? SETTINGS : null,
      { digilockerId: 'dl-1', name: 'Asha Kumari', eaadhaar },
      docTypes,
    ),
    store,
  };
  return { ports: result, store };
}

async function start(identityPorts: IdentityPorts) {
  const { url } = await startVerification(identityPorts, user, NOW);
  const parsed = new URL(url);
  return { parsed, state: parsed.searchParams.get('state') ?? '' };
}

describe('verification with DigiLocker', () => {
  it('sends the person to DigiLocker with PKCE, then verifies from their PAN', async () => {
    const { ports: p, store } = ports(['PANCR', 'HSCER']);
    const { parsed, state } = await start(p);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://digilocker.test/public/oauth2/1/authorize',
    );
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('redirect_uri')).toBe(SETTINGS.redirectUri);
    const view = await completeVerification(p, user, { code: 'good-code', state }, NOW);
    expect(view).toMatchObject({ verified: true, method: 'DIGILOCKER', documents: ['PAN'] });
    expect(store.identities.get('user-1')?.name).toBe('Asha Kumari');
    // The same code and state can't be used twice.
    await expect(
      completeVerification(p, user, { code: 'good-code', state }, NOW),
    ).rejects.toMatchObject({ code: 'IDENTITY_FAILED' });
  });

  it('counts a linked e-Aadhaar; refuses an account with no government ID', async () => {
    expect(governmentIds(true, [])).toEqual(['AADHAAR']);
    expect(governmentIds(false, ['ADHAR', 'DRVLC', 'INCER'])).toEqual([
      'AADHAAR',
      'DRIVING_LICENCE',
    ]);
    const { ports: p } = ports(['HSCER']);
    const { state } = await start(p);
    await expect(
      completeVerification(p, user, { code: 'good-code', state }, NOW),
    ).rejects.toMatchObject({ code: 'NO_GOVERNMENT_ID' });
  });

  it('one DigiLocker account verifies one FrostLink account; old or wrong attempts fail', async () => {
    const { ports: p } = ports(['PANCR']);
    const first = await start(p);
    await completeVerification(p, user, { code: 'good-code', state: first.state }, NOW);
    const other = { ...user, userId: 'user-2' };
    const { url } = await startVerification(p, other, NOW);
    const state = new URL(url).searchParams.get('state') ?? '';
    await expect(
      completeVerification(p, other, { code: 'good-code', state }, NOW),
    ).rejects.toMatchObject({ code: 'IDENTITY_IN_USE' });

    const late = ports(['PANCR']);
    const lateStart = await start(late.ports);
    const elevenMinutes = new Date(NOW.getTime() + 11 * 60 * 1000);
    await expect(
      completeVerification(
        late.ports,
        user,
        { code: 'good-code', state: lateStart.state },
        elevenMinutes,
      ),
    ).rejects.toMatchObject({ code: 'IDENTITY_FAILED' });
  });

  it('says so when DigiLocker is not connected yet', async () => {
    const { ports: p } = ports([], false, false);
    await expect(startVerification(p, user, NOW)).rejects.toMatchObject({
      code: 'IDENTITY_NOT_CONFIGURED',
    });
  });
});
