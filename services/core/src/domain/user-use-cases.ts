// P1 use cases: load → apply a pure rule → save in one transaction → build the response.
// Handlers call exactly one of these (CLAUDE.md "How to work"). Owner: P1.
import {
  profilePhotoPrefix,
  type AreaStore,
  type PhotoStore,
  type UserDirectory,
  type UserRecord,
  type UserStore,
} from '@frostlink/backend';
import {
  DomainError,
  type AreaList,
  type ListVolunteersQuery,
  type ManagerChangeRequest,
  type ManagerList,
  type ManagerSummary,
  type Me,
  type PhotoLink,
  type PhotoLinkRequest,
  type UpdateMeRequest,
  type UserId,
  type VolunteerApplicationRequest,
  type VolunteerDecisionRequest,
  type VolunteerDetail,
  type VolunteerList,
  type VolunteerSummary,
} from '@frostlink/shared';
import { managesArea, requireAreas, toArea } from './areas.ts';
import {
  appointManager,
  areasShortOfManagers,
  removeManager,
  toManagerSummary,
} from './managers.ts';
import { toMe, updateMe } from './me.ts';
import {
  applyAsVolunteer,
  assertCanManageVolunteer,
  decideOnVolunteer,
  toVolunteerDetail,
  toVolunteerSummary,
} from './volunteers.ts';

export interface UserPorts {
  users: UserStore & UserDirectory;
  areas: AreaStore;
  photos: PhotoStore;
}

/** Managers see the applicant's face through a 5-minute link (TRU-7, design §6.12). */
async function withPhoto<T extends VolunteerSummary>(
  ports: UserPorts,
  user: UserRecord,
  view: T,
): Promise<T> {
  return { ...view, photoUrl: await ports.photos.viewUrl(user.photoKey) };
}

/** POST /photo-links: an upload link for one photo of the caller's. */
export async function createPhotoLink(
  ports: UserPorts,
  user: UserRecord,
  request: PhotoLinkRequest,
  now: Date,
): Promise<PhotoLink> {
  return ports.photos.uploadLink(request.kind, user.userId, now);
}

async function requireUser(ports: UserPorts, userId: UserId, code: 'NOT_FOUND' | 'USER_NOT_FOUND') {
  const user = await ports.users.get(userId);
  if (!user) throw new DomainError(code, 'No such user');
  return user;
}

export async function updateMyProfile(
  ports: UserPorts,
  user: UserRecord,
  request: UpdateMeRequest,
  now: Date,
): Promise<Me> {
  const areas = request.duty?.onDuty ? await ports.areas.list() : [];
  const next = updateMe(user, request, areas, now);
  const saved = await ports.users.save({ previous: user, next });
  return withPhotoUrl(ports, saved, toMe(saved, now));
}

/** GET /me and PUT /me show the profile photo through a 5-minute link (21 Dec). */
export async function withPhotoUrl(ports: UserPorts, user: UserRecord, me: Me): Promise<Me> {
  return { ...me, photoUrl: await ports.photos.viewUrl(user.photoKey) };
}

export async function submitVolunteerApplication(
  ports: UserPorts,
  user: UserRecord,
  request: VolunteerApplicationRequest,
  now: Date,
): Promise<Me> {
  await requireAreas(ports.areas, [request.areaId], 'body.areaId');
  // Only a photo this user uploaded (POST /photo-links puts it under their ID).
  if (!request.photoKey.startsWith(profilePhotoPrefix(user.userId))) {
    throw new DomainError('VALIDATION_FAILED', 'Upload the photo first', {
      field: 'body.photoKey',
    });
  }
  const saved = await ports.users.save(applyAsVolunteer(user, request, now));
  return toMe(saved, now);
}

export async function listVolunteers(
  ports: UserPorts,
  actor: UserRecord,
  query: ListVolunteersQuery,
  now: Date,
): Promise<VolunteerList> {
  let areaId = query.areaId;
  if (areaId === undefined) {
    if (actor.role === 'MANAGER' && actor.managerOf.length === 1) areaId = actor.managerOf[0];
    else throw new DomainError('VALIDATION_FAILED', 'Choose an area', { field: 'query.areaId' });
  }
  if (areaId === undefined || !managesArea(actor, areaId)) {
    throw new DomainError('NOT_AREA_MANAGER', "You don't manage this area");
  }
  const page = await ports.users.listVolunteers(areaId, query.status, query.limit, query.cursor);
  return {
    items: await Promise.all(
      page.items.map((volunteer) =>
        withPhoto(ports, volunteer, toVolunteerSummary(volunteer, now)),
      ),
    ),
    nextCursor: page.nextCursor,
  };
}

export async function getVolunteer(
  ports: UserPorts,
  actor: UserRecord,
  userId: UserId,
  now: Date,
): Promise<VolunteerDetail> {
  const target = await requireUser(ports, userId, 'NOT_FOUND');
  assertCanManageVolunteer(actor, target);
  return withPhoto(
    ports,
    target,
    toVolunteerDetail(target, await ports.users.history(userId), now),
  );
}

export async function decideVolunteer(
  ports: UserPorts,
  actor: UserRecord,
  userId: UserId,
  request: VolunteerDecisionRequest,
  now: Date,
): Promise<VolunteerDetail> {
  // Checked before loading, so deciding about yourself fails the same way every time (TRU-2).
  if (actor.userId === userId) {
    throw new DomainError('CANNOT_DECIDE_OWN_APPLICATION', 'You cannot decide about yourself');
  }
  const target = await requireUser(ports, userId, 'NOT_FOUND');
  const saved = await ports.users.save(decideOnVolunteer(actor, target, request, now));
  return withPhoto(ports, saved, toVolunteerDetail(saved, await ports.users.history(userId), now));
}

/**
 * GET /admin/managers. The admin asking is listed first (21 Dec, at the humans' request): they
 * manage every area, and are marked so they can't be removed from this list.
 */
export async function listManagers(ports: UserPorts, caller?: UserRecord): Promise<ManagerList> {
  const areas = await ports.areas.list();
  const ids = areas.flatMap((area) => Object.keys(area.managers));
  const managers = await ports.users.getMany(ids);
  const admin =
    caller?.role === 'ADMIN'
      ? [{ ...toManagerSummary(caller), areaIds: areas.map((area) => area.areaId) }]
      : [];
  return {
    items: [
      ...admin,
      ...managers
        .filter((user) => user.role === 'MANAGER')
        .map(toManagerSummary)
        .sort((a, b) => a.email.localeCompare(b.email)),
    ],
  };
}

export interface ManagerChangeResult {
  manager: ManagerSummary | null;
  /** Areas left with fewer than two managers; sent as X-Warning. */
  shortAreas: string[];
}

export async function changeManager(
  ports: UserPorts,
  admin: UserRecord,
  request: ManagerChangeRequest,
  now: Date,
): Promise<ManagerChangeResult> {
  if (request.action === 'APPOINT') {
    const areas = await requireAreas(ports.areas, request.areaIds, 'body.areaIds');
    const userId = await ports.users.findIdByEmail(request.email);
    if (!userId) {
      throw new DomainError('USER_NOT_FOUND', 'This person must sign in once first', {
        field: 'body.email',
      });
    }
    const change = appointManager(
      admin,
      await requireUser(ports, userId, 'USER_NOT_FOUND'),
      request,
      now,
    );
    const saved = await ports.users.save(change);
    return { manager: toManagerSummary(saved), shortAreas: areasShortOfManagers(areas, change) };
  }

  const target = await requireUser(ports, request.userId, 'USER_NOT_FOUND');
  const change = removeManager(admin, target, request, now);
  const areas = await ports.areas.list();
  await ports.users.save(change);
  return { manager: null, shortAreas: areasShortOfManagers(areas, change) };
}

export async function listAreas(ports: UserPorts): Promise<AreaList> {
  const areas = await ports.areas.list();
  return { items: areas.map(toArea).sort((a, b) => a.name.localeCompare(b.name)) };
}
