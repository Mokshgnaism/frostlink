// GET /incidents/{incidentId}/contact and POST /incidents/{incidentId}/call (21 Dec): the
// delivery card and masked calls through Exotel. See domain/incidents/contact.ts.
import {
  DynamoIncidentStore,
  ExotelCallMasker,
  noContent,
  ok,
  routeByKey,
  withApi,
  type ApiHandler,
} from '@frostlink/backend';
import { IncidentParamsSchema } from '@frostlink/shared';
import { CognitoPhoneLookup } from '../adapters/cognito-phone-lookup.ts';
import { apiDeps, userStore } from '../adapters/wiring.ts';
import {
  getDeliveryContact,
  placeMaskedCall,
  type ContactPorts,
} from '../domain/incidents/contact.ts';

const ports: ContactPorts = {
  incidents: new DynamoIncidentStore({
    incidents: process.env.INCIDENTS_TABLE ?? '',
    events: process.env.EVENTS_TABLE ?? '',
    users: process.env.USERS_TABLE ?? '',
  }),
  users: userStore,
  calls: new ExotelCallMasker(process.env.STAGE ?? 'dev'),
  phones: new CognitoPhoneLookup(process.env.USER_POOL_ID ?? ''),
};

const routes: Record<string, ApiHandler> = {
  'GET /incidents/{incidentId}/contact': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params }) =>
      ok(await getDeliveryContact(ports, user, params.incidentId), { 'cache-control': 'no-store' }),
  ),
  'POST /incidents/{incidentId}/call': withApi(
    apiDeps,
    { auth: 'ANY', params: IncidentParamsSchema },
    async ({ user, params }) => {
      await placeMaskedCall(ports, user, params.incidentId);
      return noContent();
    },
  ),
};

export const handler = routeByKey(routes);
