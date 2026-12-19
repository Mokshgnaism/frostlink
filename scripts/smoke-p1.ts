// Live check of every P1 endpoint against a deployed stage. Run scripts/seed.ts first: this
// script changes the seeded reporter and volunteer1, and the seed resets them. Owner: P1.
//
//   corepack pnpm --filter @frostlink/scripts smoke:p1 -- --stage dev
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { DynamoUserStore } from '@frostlink/backend';
import {
  HOME_ALERT_RADIUS_M,
  type Me,
  type PhotoLink,
  type VolunteerDetail,
  type VolunteerList,
} from '@frostlink/shared';
import { ssmParameter, testClients, type ApiResponse } from './lib/api-client.ts';
import { PILOT_AREA } from './lib/test-accounts.ts';

const { values } = parseArgs({ options: { stage: { type: 'string', default: 'dev' } } });
const stage = values.stage;

let failures = 0;
function check(name: string, response: ApiResponse, status: number, extra = true): void {
  const passed = response.status === status && extra;
  if (!passed) failures += 1;
  const detail = passed ? '' : `  got ${String(response.status)} ${JSON.stringify(response.body)}`;
  process.stdout.write(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail}\n`);
}

const { clients } = await testClients(stage, [
  'admin',
  'manager1',
  'manager2',
  'volunteer1',
  'applicant',
  'reporter',
]);
const { admin, manager1, volunteer1, applicant, reporter } = clients;
if (!admin || !manager1 || !volunteer1 || !applicant || !reporter)
  throw new Error('sign-in failed');

const areas = await reporter.get<{ items: { areaId: string }[] }>('/areas');
check(
  'GET /areas lists the pilot area',
  areas,
  200,
  areas.body.items.some((a) => a.areaId === PILOT_AREA.areaId),
);

const me = await reporter.get<Me>('/me');
check('GET /me for the reporter', me, 200, me.body.role === 'MEMBER');
const reporterId = me.body.userId;
const managerMe = await manager1.get<Me>('/me');
const volunteer1Me = await volunteer1.get<Me>('/me');

const application = {
  fullName: 'Priya Test',
  displayName: 'Priya',
  photoKey: `profile/${reporterId}/test-priya.jpg`,
  organisation: 'Test college',
  areaId: PILOT_AREA.areaId,
  helpOffered: ['BLANKETS', 'FOOD'],
  ageConfirmed18Plus: true,
  safetyRulesAccepted: true,
  safetyRulesVersion: '2026-12-18',
};
check(
  'ALREADY_APPLIED for a second application',
  await applicant.post('/volunteer-applications', {
    ...application,
    displayName: 'Nikhil',
    photoKey: `profile/${(await applicant.get<Me>('/me')).body.userId}/nikhil.jpg`,
  }),
  409,
);
const applied = await reporter.post<Me>('/volunteer-applications', application);
check(
  'TRU-1: applying makes the reporter an APPLICANT',
  applied,
  201,
  applied.body.volunteer?.status === 'APPLICANT',
);

const centre = { lat: PILOT_AREA.centre.lat, lng: PILOT_AREA.centre.lng };
check(
  'TRU-1: an applicant cannot go on duty',
  await reporter.put('/me', { duty: { onDuty: true, base: centre } }),
  403,
);

const list = await manager1.get<VolunteerList>('/manager/volunteers?status=APPLICANT');
check(
  'GET /manager/volunteers shows the new applicant',
  list,
  200,
  list.body.items.some((item) => item.userId === reporterId),
);
check(
  'GET /manager/volunteers/{userId}',
  await manager1.get(`/manager/volunteers/${reporterId}`),
  200,
);

const approve = {
  action: 'APPROVE',
  meetingMode: 'VIDEO_CALL',
  idTypeChecked: 'COLLEGE_ID',
  reference: { name: 'Test Reference', relation: 'Faculty advisor' },
  areaIds: [PILOT_AREA.areaId],
  jobTypes: ['BLANKETS'],
  reason: 'Smoke test approval',
};
check(
  'TRU-2: a manager cannot approve themselves',
  await manager1.post(`/manager/volunteers/${managerMe.body.userId}/decision`, approve),
  403,
);
const noReference = await manager1.post(`/manager/volunteers/${reporterId}/decision`, {
  ...approve,
  reference: undefined,
});
check(
  'TRU-3: APPROVE without a reference is refused, naming the field',
  noReference,
  400,
  (noReference.body as { field?: string }).field === 'body.reference',
);
const approved = await manager1.post<Partial<VolunteerDetail>>(
  `/manager/volunteers/${reporterId}/decision`,
  approve,
);
check('TRU-3: APPROVE records the approval', approved, 200, approved.body.approvals?.length === 1);

const onDuty = await reporter.put<Me>('/me', { duty: { onDuty: true, base: centre } });
check(
  'VOL-2: an approved volunteer goes on duty',
  onDuty,
  200,
  onDuty.body.volunteer?.duty.onDuty === true,
);
check(
  'VOL-1: offersNow outside the approved job types is refused',
  await reporter.put('/me', { preferences: { offersNow: ['TRANSPORT'] } }),
  403,
);

check(
  'SUSPEND',
  await manager1.post(`/manager/volunteers/${reporterId}/decision`, {
    action: 'SUSPEND',
    reason: 'Smoke test',
  }),
  200,
);
check(
  'TRU-4: a suspended volunteer is refused on the next request',
  await reporter.put('/me', { duty: { onDuty: true, base: centre } }),
  403,
);

const managers = await admin.get<{ items: unknown[] }>('/admin/managers');
check(
  'GET /admin/managers lists the seeded managers',
  managers,
  200,
  managers.body.items.length >= 2,
);
check('a manager cannot use admin endpoints', await manager1.get('/admin/managers'), 403);

const volunteer1Email = volunteer1Me.body.email;
check(
  'MAN-4: appoint a manager',
  await admin.post('/admin/managers', {
    action: 'APPOINT',
    email: volunteer1Email,
    group: 'Smoke test group',
    areaIds: [PILOT_AREA.areaId],
    reason: 'Smoke test',
  }),
  200,
);
check('the new manager can list volunteers', await volunteer1.get('/manager/volunteers'), 200);
check(
  'MAN-4: remove the manager',
  await admin.post('/admin/managers', {
    action: 'REMOVE',
    userId: volunteer1Me.body.userId,
    reason: 'Smoke test',
  }),
  204,
);
check(
  'MAN-4: the removed manager is refused on the next request',
  await volunteer1.get('/manager/volunteers'),
  403,
);

// ---- Alerts near home (HOM-1, HOM-2, HOM-5): set homes through the API, query the real index.
const residents = new DynamoUserStore(await ssmParameter(`/frostlink/${stage}/users-table-name`));
const manager2 = clients.manager2;
if (!manager2) throw new Error('sign-in failed');
const near = { lat: centre.lat + 0.0072, lng: centre.lng }; // ~800 m north
const veryNear = { lat: centre.lat + 0.0007, lng: centre.lng }; // ~80 m
const far = { lat: centre.lat + 0.0135, lng: centre.lng }; // ~1.5 km
const homeSaved = await applicant.put<Me>('/me', { home: near });
check(
  'HOM-1: save a home, rounded',
  homeSaved,
  200,
  homeSaved.body.home?.lat === Number(near.lat.toFixed(3)),
);
check('HOM-1: another user saves a home', await manager2.put('/me', { home: veryNear }), 200);
check('HOM-1: a third user saves a far home', await admin.put('/me', { home: far }), 200);
const applicantId = (await applicant.get<Me>('/me')).body.userId;
const manager2Id = (await manager2.get<Me>('/me')).body.userId;
const adminId = (await admin.get<Me>('/me')).body.userId;
const found = await residents.residentsNear(centre, HOME_ALERT_RADIUS_M);
check(
  'HOM-2: residents within 1 km found nearest first; 1.5 km left out',
  { status: 200, body: found, headers: new Headers() },
  200,
  found.indexOf(manager2Id) === 0 && found.includes(applicantId) && !found.includes(adminId),
);
check('HOM-1: delete a home', await applicant.put('/me', { home: null }), 200);
const afterDelete = await residents.residentsNear(centre, HOME_ALERT_RADIUS_M);
check(
  'HOM-1: a deleted home gets no alert',
  { status: 200, body: afterDelete, headers: new Headers() },
  200,
  !afterDelete.includes(applicantId),
);
await manager2.put('/me', { home: null });
await admin.put('/me', { home: null });

// ---- Idempotency-Key replay (QUA-2)
const replayKey = randomUUID();
const firstWrite = await reporter.request<Me>(
  'PUT',
  '/me',
  { displayName: 'Replay test' },
  replayKey,
);
const replayed = await reporter.request<Me>(
  'PUT',
  '/me',
  { displayName: 'Replay test' },
  replayKey,
);
check(
  'QUA-2: a retry with the same key gets the first response again',
  replayed,
  200,
  replayed.headers.get('idempotent-replayed') === 'true' &&
    JSON.stringify(replayed.body) === JSON.stringify(firstWrite.body),
);
check(
  'QUA-2: the same key with another body is refused',
  await reporter.request('PUT', '/me', { displayName: 'Other' }, replayKey),
  422,
);
check(
  'a write without an Idempotency-Key is refused',
  await reporter.request('PUT', '/me', { displayName: 'No key' }, null),
  400,
);

// ---- Profile photo upload (design §6.12)
const link = await reporter.post<PhotoLink>('/photo-links', { kind: 'PROFILE' });
check(
  'POST /photo-links gives an upload link under the caller',
  link,
  200,
  link.body.key.startsWith(`profile/${reporterId}/`),
);
// The smallest valid JPEG: SOI + EOI markers.
const tinyJpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
const uploadForm = new FormData();
for (const [name, value] of Object.entries(link.body.fields)) uploadForm.append(name, value);
uploadForm.append('file', tinyJpeg);
const uploaded = await fetch(link.body.url, { method: 'POST', body: uploadForm });
check(
  'the photo uploads to S3 with that link',
  { status: uploaded.status, body: null, headers: uploaded.headers },
  204,
);
const tooBig = new FormData();
for (const [name, value] of Object.entries(link.body.fields)) tooBig.append(name, value);
tooBig.append('file', new Blob([new Uint8Array(link.body.maxBytes + 1)], { type: 'image/jpeg' }));
const refused = await fetch(link.body.url, { method: 'POST', body: tooBig });
check(
  'S3 refuses a photo over the size limit',
  { status: refused.status, body: null, headers: refused.headers },
  400,
);

process.stdout.write(
  failures === 0 ? 'All P1 checks passed\n' : `${String(failures)} check(s) failed\n`,
);
process.exitCode = failures === 0 ? 0 : 1;
