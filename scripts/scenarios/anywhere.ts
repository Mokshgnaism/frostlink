// 21 Dec: FrostLink works anywhere. A report far from every pilot area reaches on-duty
// volunteers within 30 km of it; a volunteer can reject it and the next nearest is asked at
// once; the managers see the rejection; then the normal delivery runs to the end.
//
//   corepack pnpm --filter @frostlink/scripts seed -- --stage dev
//   corepack pnpm --filter @frostlink/scripts scenarios:anywhere -- --stage dev
//
// The spot is a public landmark (India Gate, Delhi), about 1,100 km from the pilot area; duty
// bases are invented points north of it, never anyone's real position. Owner: P3.
import { parseArgs } from 'node:util';
import type {
  CreateReportRequest,
  DeliveryContact,
  IncidentDetail,
  IncidentSummary,
  LatLng,
  LiveTracking,
  Page,
  ReportReceipt,
} from '@frostlink/shared';
import { testClients, type ApiClient } from '../lib/api-client.ts';

const { values } = parseArgs({ options: { stage: { type: 'string', default: 'dev' } } });

let failures = 0;
function check(name: string, passed: boolean, detail: unknown = ''): void {
  if (!passed) failures += 1;
  process.stdout.write(
    `${passed ? 'PASS' : 'FAIL'}  ${name}${passed ? '' : `  ${JSON.stringify(detail)}`}\n`,
  );
}
const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
async function waitFor<T>(read: () => Promise<T>, test: (value: T) => boolean, ms = 20_000) {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!test(value) && Date.now() < deadline) {
    await sleep(1500);
    value = await read();
  }
  return value;
}

const SPOT: LatLng = { lat: 28.6129, lng: 77.2295 };
const north = (km: number): LatLng => ({ lat: SPOT.lat + km / 111.2, lng: SPOT.lng });

const { clients } = await testClients(values.stage, [
  'manager1',
  'volunteer1',
  'volunteer2',
  'volunteer3',
  'volunteer4',
  'volunteer5',
  'reporter',
]);
const { manager1, reporter, volunteer1, volunteer2, volunteer3, volunteer4, volunteer5 } = clients;
if (
  !manager1 ||
  !reporter ||
  !volunteer1 ||
  !volunteer2 ||
  !volunteer3 ||
  !volunteer4 ||
  !volunteer5
) {
  throw new Error('sign-in failed');
}
const everyone = [volunteer1, volunteer2, volunteer3, volunteer4, volunteer5];

const offers = (client: ApiClient) =>
  client.get<Page<IncidentSummary>>('/incidents?view=OFFERS').then((r) => r.body.items);
const offerFor = async (client: ApiClient, id: string) =>
  (await offers(client)).find((item) => item.incidentId === id);
const detail = (client: ApiClient, id: string) =>
  client.get<IncidentDetail>(`/incidents/${id}`).then((r) => r.body);

process.stdout.write(
  '\n== Anywhere: a report 1,100 km from the pilot area, volunteers within 30 km\n',
);
// Nearest first: volunteer1 at 3 km, volunteer2 at 6 km, volunteer3 at 45 km (too far).
await Promise.all(everyone.map((client) => client.put('/me', { duty: { onDuty: false } })));
const duty = await Promise.all([
  volunteer1.put('/me', { duty: { onDuty: true, base: north(3) } }),
  volunteer2.put('/me', { duty: { onDuty: true, base: north(6) } }),
  volunteer3.put('/me', { duty: { onDuty: true, base: north(45) } }),
]);
check(
  'volunteers go on duty far from the pilot area',
  duty.every((r) => r.status === 200),
  duty.map((r) => r.body),
);

const report: CreateReportRequest = {
  type: 'HELP',
  category: 'FOOD',
  quantity: 2,
  people: 2,
  needBy: new Date(Date.now() + 6 * 3600_000).toISOString(),
  sensitive: 'NO',
  reporterStaying: true,
  location: { point: SPOT, accuracyM: 20, source: 'GPS', landmark: 'Test scenario: India Gate' },
};
const sent = await reporter.post<ReportReceipt>('/reports', report);
check('report accepted', sent.status === 201, sent.body);
const id = sent.body.incident.incidentId;
check(
  'the report is searched, not sent straight to managers',
  sent.body.incident.state === 'OPEN',
  sent.body.incident,
);

const first = await waitFor(
  () => offerFor(volunteer1, id),
  (offer) => offer !== undefined,
);
check('the nearest volunteer (3 km) is asked', first?.offerOutcome === 'PENDING', first);

process.stdout.write('\n== Reject: the next nearest volunteer is asked at once\n');
const rejected = await volunteer1.post<IncidentDetail>(`/incidents/${id}/decline`, {});
check('volunteer1 rejects', rejected.status === 200, rejected.body);
check(
  'it leaves volunteer1’s current orders',
  (await offerFor(volunteer1, id))?.offerOutcome === 'DECLINED',
);
const second = await waitFor(
  () => offerFor(volunteer2, id),
  (offer) => offer !== undefined,
  5_000,
);
check('volunteer2 (6 km) is asked straight away', second?.offerOutcome === 'PENDING', second);
const area = await manager1.get<Page<IncidentSummary>>('/incidents?view=AREA');
const seen = area.body.items.find((item) => item.incidentId === id);
check('the manager sees one rejection', seen?.declinedCount === 1, seen);
const again = await volunteer1.post(`/incidents/${id}/accept`, {});
check('volunteer1 can no longer take it', again.status === 403, again.body);

process.stdout.write('\n== Pick up, deliver, complete\n');
const accepted = await volunteer2.post<IncidentDetail>(`/incidents/${id}/accept`, {});
check(
  'volunteer2 picks it up',
  accepted.status === 200 && accepted.body.state === 'ASSIGNED',
  accepted.body,
);
check('the reporter sees it assigned', (await detail(reporter, id)).state === 'ASSIGNED');

// Live tracking and the delivery card (21 Dec): the partner shares a position 4 km out; the
// reporter sees it with the time left; nobody else does; calls wait for the Exotel keys.
const shared = await volunteer2.put(`/incidents/${id}/tracking`, { point: north(4) });
check('the partner shares their live location', shared.status === 204, shared.body);
const live = await reporter.get<LiveTracking>(`/incidents/${id}/tracking`);
check(
  'the reporter sees the partner moving, with the time left',
  live.status === 200 && live.body.partner.point !== null && (live.body.etaMinutes ?? 0) > 0,
  live.body,
);
const outsider = await volunteer1.get(`/incidents/${id}/tracking`);
check('another volunteer cannot see it', outsider.status === 404, outsider.body);
const card = await reporter.get<DeliveryContact>(`/incidents/${id}/contact`);
check(
  'the delivery card shows the partner and the order, no real number',
  card.status === 200 &&
    card.body.partner !== null &&
    card.body.order.quantity === 2 &&
    !JSON.stringify(card.body).includes('+91'),
  card.body,
);
// Never place a real call from a test: once Exotel is set up, this step is skipped.
if (!card.body.callNumber) {
  const ring = await reporter.post(`/incidents/${id}/call`, {});
  check('calling waits for the Exotel keys', ring.status === 503, ring.body);
}
const start = await volunteer2.post(`/incidents/${id}/start`, { etaMinutes: 10 });
check('start: on the way', start.status === 200, start.body);
const arrived = await volunteer2.post(`/incidents/${id}/check-in`, { arrived: true });
check('check-in: arrived', arrived.status === 200, arrived.body);
const finish = await volunteer2.post<IncidentDetail>(`/incidents/${id}/finish`, {
  kind: 'DELIVERY',
  quantityDelivered: 2,
});
check('finish: awaiting confirmation', finish.body.state === 'AWAITING_CONFIRMATION', finish.body);
const confirm = await reporter.post<IncidentDetail>(`/incidents/${id}/confirm`, {
  received: true,
  rating: 5,
});
check('reporter confirms: completed', confirm.body.state === 'RESOLVED', confirm.body);
check('the 45 km volunteer was never asked', (await offerFor(volunteer3, id)) === undefined);

await Promise.all(everyone.map((client) => client.put('/me', { duty: { onDuty: false } })));
process.stdout.write(failures === 0 ? '\nALL PASSED\n' : `\n${String(failures)} FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
