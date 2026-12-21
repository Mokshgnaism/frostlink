// Submission tests 1, 2, 3, 4 and 10 against a deployed stage (requirements, "The 13 tests").
// Run the seed first: it resets the test accounts (no active request, no open reports).
//
//   corepack pnpm --filter @frostlink/scripts seed -- --stage dev
//   corepack pnpm --filter @frostlink/scripts scenarios -- --stage dev
//
// Assumes demo mode (TIME_SCALE 60): one requirement minute is one real second. Owner: P3.
import { parseArgs } from 'node:util';
import type {
  CreateReportRequest,
  IncidentDetail,
  IncidentSummary,
  LatLng,
  ManagerQueue,
  Page,
  ReportReceipt,
} from '@frostlink/shared';
import { testClients, type ApiClient, type ApiResponse } from '../lib/api-client.ts';
import { PILOT_AREA } from '../lib/test-accounts.ts';

const { values } = parseArgs({
  options: {
    stage: { type: 'string', default: 'dev' },
    'time-scale': { type: 'string', default: '60' },
    only: { type: 'string' },
  },
});
const stage = values.stage;
const timeScale = Number(values['time-scale']);
/** Real milliseconds for a number of requirement minutes, plus a margin for timers and Lambda. */
const minutes = (count: number) => Math.ceil((count * 60_000) / timeScale) + 6_000;

let failures = 0;
function check(name: string, passed: boolean, detail: unknown = ''): void {
  if (!passed) failures += 1;
  const extra = passed ? '' : `  ${JSON.stringify(detail)}`;
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'}  ${name}${extra}\n`);
}

function say(line: string): void {
  process.stdout.write(`\n== ${line}\n`);
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Polls until `test` passes or the time runs out; returns the last value either way. */
async function waitFor<T>(read: () => Promise<T>, test: (value: T) => boolean, ms: number) {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!test(value) && Date.now() < deadline) {
    await sleep(1500);
    value = await read();
  }
  return value;
}

/** About `km` north of the pilot centre: a duty base, never anyone's real position. */
function north(km: number): LatLng {
  return { lat: PILOT_AREA.centre.lat + km / 111.2, lng: PILOT_AREA.centre.lng };
}

const { clients } = await testClients(stage, [
  'manager1',
  'volunteer1',
  'volunteer2',
  'volunteer3',
  'volunteer4',
  'volunteer5',
  'applicant',
  'reporter',
]);
const { manager1, applicant, reporter } = clients;
const volunteers = ['volunteer1', 'volunteer2', 'volunteer3', 'volunteer4', 'volunteer5'].map(
  (key) => {
    const client = clients[key];
    if (!client) throw new Error(`sign-in failed for ${key}`);
    return client;
  },
);
if (!manager1 || !applicant || !reporter) throw new Error('sign-in failed');
const [v1, v2] = volunteers as [ApiClient, ApiClient, ...ApiClient[]];

/** Puts exactly these volunteers on duty (the rest off), at 0.3, 0.5, 0.7 … km. */
async function onDuty(chosen: ApiClient[]): Promise<void> {
  await Promise.all(
    volunteers.map((client, index) =>
      client.put(
        '/me',
        chosen.includes(client)
          ? { duty: { onDuty: true, base: north(0.3 + index * 0.2) } }
          : { duty: { onDuty: false } },
      ),
    ),
  );
}

function helpReport(overrides: Partial<CreateReportRequest> = {}): CreateReportRequest {
  return {
    type: 'HELP',
    category: 'BLANKETS',
    quantity: 3,
    people: 2,
    needBy: new Date(Date.now() + 6 * 3600_000).toISOString(),
    sensitive: 'NO',
    reporterStaying: true,
    location: {
      point: PILOT_AREA.centre,
      accuracyM: 15,
      source: 'GPS',
      landmark: 'Test scenario: near the main gate',
    },
    ...overrides,
  } as CreateReportRequest;
}

async function report(overrides: Partial<CreateReportRequest> = {}): Promise<string> {
  const sent = await reporter?.post<ReportReceipt>('/reports', helpReport(overrides));
  if (sent?.status !== 201) throw new Error(`POST /reports: ${JSON.stringify(sent?.body)}`);
  return sent.body.incident.incidentId;
}

const detail = (client: ApiClient, id: string) =>
  client.get<IncidentDetail>(`/incidents/${id}`).then((response) => response.body);

const offered = (client: ApiClient, id: string) =>
  waitFor(
    () => client.get<Page<IncidentSummary>>('/incidents?view=OFFERS'),
    (response) => response.body.items.some((item) => item.incidentId === id),
    minutes(2),
  ).then((response) => response.body.items.some((item) => item.incidentId === id));

async function deliver(client: ApiClient, id: string): Promise<void> {
  const start = await client.post<IncidentDetail>(`/incidents/${id}/start`, { etaMinutes: 5 });
  check('start: on the way', start.status === 200, start.body);
  const arrived = await client.post(`/incidents/${id}/check-in`, { arrived: true });
  check('check-in: arrived', arrived.status === 200, arrived.body);
  const finish = await client.post<IncidentDetail>(`/incidents/${id}/finish`, {
    kind: 'DELIVERY',
    quantityDelivered: 3,
  });
  check(
    'finish: awaiting confirmation',
    finish.body.state === 'AWAITING_CONFIRMATION',
    finish.body,
  );
}

async function confirmReceived(id: string): Promise<void> {
  const confirmed = await reporter?.post<IncidentDetail>(`/incidents/${id}/confirm`, {
    received: true,
  });
  check('reporter confirms: resolved', confirmed?.body.state === 'RESOLVED', confirmed?.body);
}

const run = (name: string) => !values.only || values.only.split(',').includes(name);

// ------------------------------------------------------------------------------------ test 1
if (run('1')) {
  say('Test 1: an unapproved volunteer gets no offer and no location');
  await onDuty([v1]);
  const id = await report();
  check('volunteer1 is offered', await offered(v1, id));
  const applicantOffers = await applicant.get<Page<IncidentSummary>>('/incidents?view=OFFERS');
  check(
    'applicant has no offers',
    !applicantOffers.body.items.some((item) => item.incidentId === id),
    applicantOffers.body,
  );
  const accept = await applicant.post(`/incidents/${id}/accept`, {});
  check('applicant cannot accept (403)', accept.status === 403, accept.body);
  const location: ApiResponse = await applicant.get(`/incidents/${id}/location`);
  check('applicant gets no location', location.status === 403 || location.status === 404);
  await reporter.post(`/incidents/${id}/cancel`, {});
}

// ------------------------------------------------------------------------------------ test 2
if (run('2')) {
  say('Test 2: normal delivery');
  await onDuty([v1]);
  const id = await report();
  check('volunteer1 is offered within wave 1', await offered(v1, id));
  const accept = await v1.post<IncidentDetail>(`/incidents/${id}/accept`, {});
  check('accept: assigned', accept.body.state === 'ASSIGNED', accept.body);
  const location: ApiResponse = await v1.get(`/incidents/${id}/location`);
  check('holder sees the exact location', location.status === 200, location.body);
  await deliver(v1, id);
  await confirmReceived(id);
}

// ------------------------------------------------------------------------------------ test 3
if (run('3')) {
  say('Test 3: no-show reassignment (15 min to start, scaled)');
  await onDuty([v1, v2]);
  const id = await report();
  check('volunteer1 is offered', await offered(v1, id));
  await v1.post(`/incidents/${id}/accept`, {});
  process.stdout.write('   volunteer1 accepts and never starts…\n');
  const reopened = await waitFor(
    () => detail(reporter, id),
    (incident) => incident.timeline.some((entry) => entry.type === 'PLACE_TIMED_OUT'),
    minutes(15) + minutes(1),
  );
  check(
    'place timed out with reason NOT_STARTED_IN_TIME',
    reopened.timeline.some((entry) => entry.reason === 'NOT_STARTED_IN_TIME'),
    reopened.timeline,
  );
  check('volunteer2 is offered by the new search', await offered(v2, id));
  const accept = await v2.post<IncidentDetail>(`/incidents/${id}/accept`, {});
  check('volunteer2 accepts', accept.status === 200, accept.body);
  const oldHolder: ApiResponse = await v1.get(`/incidents/${id}/location`);
  check('volunteer1 lost the location', oldHolder.status === 403, oldHolder.body);
  await deliver(v2, id);
  await confirmReceived(id);
}

// ------------------------------------------------------------------------------------ test 4
if (run('4')) {
  say('Test 4: five accept three places at once; exactly three succeed');
  await onDuty(volunteers);
  const id = await report();
  const places = await manager1.post<IncidentDetail>(`/manager/incidents/${id}/decision`, {
    action: 'SET_PLACES',
    places: 3,
    reason: 'Test 4: three volunteers needed',
  });
  check('manager sets 3 places', places.body.placesTotal === 3, places.body);
  const allOffered = await Promise.all(volunteers.map((client) => offered(client, id)));
  check('all five are offered', allOffered.every(Boolean), allOffered);
  const results = await Promise.all(
    volunteers.map((client) => client.post(`/incidents/${id}/accept`, {})),
  );
  const accepted = results.filter((result) => result.status === 200).length;
  const full = results.filter(
    (result) => (result.body as { code?: string } | null)?.code === 'PLACES_FULL',
  ).length;
  check(
    'exactly 3 accepted',
    accepted === 3,
    results.map((result) => result.status),
  );
  check(
    'the other 2 got PLACES_FULL',
    full === 2,
    results.map((result) => result.body),
  );
  const after = await detail(reporter, id);
  check('incident shows 3 of 3 places', after.placesTaken === 3, after);
  await reporter.post(`/incidents/${id}/cancel`, {});
}

// ----------------------------------------------------------------------------------- test 10
if (run('10')) {
  say('Test 10: nobody accepts; the search widens twice, then the managers get it');
  await onDuty([]);
  const id = await report();
  const escalated = await waitFor(
    () => detail(reporter, id),
    (incident) => incident.state === 'ESCALATED',
    minutes(30) + minutes(1),
  );
  check('escalated after 30 min (scaled)', escalated.state === 'ESCALATED', escalated.state);
  const waves = escalated.timeline.filter(
    (entry) => entry.type === 'OFFERS_SENT' || entry.type === 'SEARCH_FOUND_NOBODY',
  ).length;
  check('three search waves ran (10, 20, 30 km)', waves === 3, escalated.timeline);
  const queue = await manager1.get<ManagerQueue>('/manager/queue');
  check(
    'it is in the manager queue as ESCALATED',
    queue.body.items.some((item) => item.incident?.incidentId === id && item.kind === 'ESCALATED'),
    queue.body,
  );
  const closed = await manager1.post<IncidentDetail>(`/manager/incidents/${id}/decision`, {
    action: 'CLOSE',
    reason: 'Test 10: closed by the scenario',
  });
  check('manager closes it as UNMET', closed.body.state === 'UNMET', closed.body);
}

await onDuty([]);
process.stdout.write(`\n${failures === 0 ? 'ALL PASSED' : `${String(failures)} FAILED`}\n`);
process.exitCode = failures === 0 ? 0 : 1;
