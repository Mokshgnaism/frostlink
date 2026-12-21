// Account verification with DigiLocker (21 Dec; owner: P1).
//   POST /me/identity/start     → { url } of DigiLocker's sign-in and consent page
//   POST /me/identity/complete  { code, state } from the app's /verify/digilocker page
import {
  DynamoIdentityStore,
  ok,
  routeByKey,
  SsmDigiLocker,
  withApi,
  type ApiHandler,
} from '@frostlink/backend';
import { IdentityCompleteSchema } from '@frostlink/shared';
import { apiDeps } from '../adapters/wiring.ts';
import { completeVerification, startVerification, type IdentityPorts } from '../domain/identity.ts';

const ports: IdentityPorts = {
  provider: new SsmDigiLocker(process.env.STAGE ?? 'dev'),
  store: new DynamoIdentityStore(process.env.USERS_TABLE ?? ''),
};

const routes: Record<string, ApiHandler> = {
  'POST /me/identity/start': withApi(
    apiDeps,
    { auth: 'ANY', idempotent: false },
    async ({ user, now }) => ok(await startVerification(ports, user, now)),
  ),
  'POST /me/identity/complete': withApi(
    apiDeps,
    { auth: 'ANY', body: IdentityCompleteSchema, idempotent: false },
    async ({ user, body, now }) => ok(await completeVerification(ports, user, body, now)),
  ),
};

export const handler = routeByKey(routes);
