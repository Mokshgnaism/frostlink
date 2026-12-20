// POST /reports (REP-1…REP-7, SAF-3). Creates the incident, stores the exact point only in
// SecureLocations, and starts the search. Idempotent through withApi (QUA-2).
import { created, withApi } from '@frostlink/backend';
import { CreateReportRequestSchema } from '@frostlink/shared';
import { incidentPorts } from '../adapters/incident-wiring.ts';
import { apiDeps } from '../adapters/wiring.ts';
import { submitReport } from '../domain/incidents/intake.ts';

export const handler = withApi(
  apiDeps,
  { auth: 'ANY', body: CreateReportRequestSchema },
  async ({ user, body, now }) => {
    const receipt = await submitReport(incidentPorts, user, body, now);
    return created(receipt, `/incidents/${receipt.incident.incidentId}`);
  },
);
