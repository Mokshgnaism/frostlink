// Account verification with a government ID through DigiLocker (21 Dec; owner: P1).
// 1. start: a fresh state and PKCE verifier are kept for 10 minutes; the person goes to
//    DigiLocker's own sign-in and consent page.
// 2. complete: DigiLocker sends them back with a code. The server exchanges it (secret and
//    verifier never reach the browser), reads which government IDs the account holds, and marks
//    the FrostLink account verified. One DigiLocker account verifies one FrostLink account.
// Nothing identifying is kept: no ID numbers, no date of birth, no mobile; only the kinds of ID,
// the time, the name on record, and a hash of the DigiLocker account ID.
import { createHash, randomBytes } from 'node:crypto';
import {
  authorizeUrl,
  type IdentityProvider,
  type IdentityStore,
  type UserRecord,
} from '@frostlink/backend';
import {
  DomainError,
  GOVERNMENT_ID_DOCTYPES,
  type GovernmentId,
  type IdentityComplete,
  type IdentityStart,
  type IdentityView,
} from '@frostlink/shared';

export interface IdentityPorts {
  provider: IdentityProvider;
  store: IdentityStore;
}

const PENDING_MS = 10 * 60 * 1000;

const base64url = (buffer: Buffer) => buffer.toString('base64url');

export function identityView(user: UserRecord): IdentityView {
  const identity = user.identity;
  return identity
    ? {
        verified: true,
        method: identity.method,
        documents: identity.documents,
        verifiedAt: identity.verifiedAt,
        name: identity.name,
      }
    : { verified: false, method: null, documents: [], verifiedAt: null, name: null };
}

/** POST /me/identity/start. */
export async function startVerification(
  ports: IdentityPorts,
  user: UserRecord,
  now: Date,
): Promise<IdentityStart> {
  if (user.identity) throw new DomainError('INVALID_STATE', 'This account is already verified');
  const settings = await ports.provider.settings();
  if (!settings) {
    throw new DomainError('IDENTITY_NOT_CONFIGURED', 'DigiLocker is not connected yet');
  }
  const state = base64url(randomBytes(24));
  const verifier = base64url(randomBytes(48)); // 64 characters, within PKCE's 43–128
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  await ports.store.putPending({
    userId: user.userId,
    state,
    verifier,
    createdAt: now.toISOString(),
  });
  return { url: authorizeUrl(settings, state, challenge) };
}

/** Which government IDs a DigiLocker account shows. */
export function governmentIds(eaadhaar: boolean, docTypes: string[]): GovernmentId[] {
  const found = new Set<GovernmentId>();
  if (eaadhaar) found.add('AADHAAR');
  for (const docType of docTypes) {
    if (Object.hasOwn(GOVERNMENT_ID_DOCTYPES, docType)) {
      found.add(GOVERNMENT_ID_DOCTYPES[docType as keyof typeof GOVERNMENT_ID_DOCTYPES]);
    }
  }
  return [...found];
}

/** POST /me/identity/complete. */
export async function completeVerification(
  ports: IdentityPorts,
  user: UserRecord,
  request: IdentityComplete,
  now: Date,
): Promise<IdentityView> {
  const pending = await ports.store.takePending(user.userId, request.state);
  if (!pending || now.getTime() - Date.parse(pending.createdAt) > PENDING_MS) {
    throw new DomainError('IDENTITY_FAILED', 'Start the verification again');
  }
  const settings = await ports.provider.settings();
  if (!settings) throw new DomainError('IDENTITY_NOT_CONFIGURED', 'DigiLocker is not connected');

  let documents: GovernmentId[];
  let account;
  try {
    account = await ports.provider.exchange(settings, request.code, pending.verifier);
    const docTypes = await ports.provider.issuedDocTypes(settings, account.accessToken);
    documents = governmentIds(account.eaadhaar, docTypes);
  } catch {
    throw new DomainError('IDENTITY_FAILED', 'DigiLocker did not confirm the account');
  }
  if (documents.length === 0) {
    throw new DomainError('NO_GOVERNMENT_ID', 'No Aadhaar, PAN or driving licence in DigiLocker');
  }
  const ownerHash = createHash('sha256').update(`digilocker:${account.digilockerId}`).digest('hex');
  if (!(await ports.store.claimOwner(ownerHash, user.userId))) {
    throw new DomainError('IDENTITY_IN_USE', 'This DigiLocker account verified another account');
  }
  const identity = {
    method: 'DIGILOCKER' as const,
    documents,
    verifiedAt: now.toISOString(),
    name: account.name,
  };
  await ports.store.setIdentity(user.userId, identity);
  return identityView({ ...user, identity });
}
