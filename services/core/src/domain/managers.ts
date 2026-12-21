// Appointing and removing managers (MAN-3, MAN-4; p1 doc §3.7–3.8). Owner: P1.
import type { AreaRecord, UserChange, UserRecord } from '@frostlink/backend';
import {
  DomainError,
  MIN_MANAGERS_PER_AREA,
  type AreaId,
  type ManagerChangeRequest,
  type ManagerSummary,
} from '@frostlink/shared';
import { personRef } from './areas.ts';

export const ROLE_SK_PREFIX = 'ROLE#';

type Appoint = Extract<ManagerChangeRequest, { action: 'APPOINT' }>;
type Remove = Extract<ManagerChangeRequest, { action: 'REMOVE' }>;

/** Makes `target` a manager of the given areas. */
export function appointManager(
  admin: UserRecord,
  target: UserRecord,
  request: Appoint,
  now: Date,
): UserChange {
  if (target.role === 'MANAGER') {
    throw new DomainError('ALREADY_MANAGER', 'This person is already a manager');
  }
  if (target.role === 'ADMIN') {
    throw new DomainError('INVALID_STATE', 'The admin cannot be appointed as a manager', {
      details: { current: 'ADMIN' },
    });
  }
  const at = now.toISOString();
  const by = personRef(admin);
  return {
    previous: target,
    next: {
      ...target,
      role: 'MANAGER',
      managerOf: request.areaIds,
      managerGroup: request.group,
      managerAppointedBy: by,
      managerAppointedAt: at,
    },
    history: [
      {
        sk: `${ROLE_SK_PREFIX}${at}`,
        data: {
          action: 'APPOINT',
          by,
          at,
          reason: request.reason,
          areaIds: request.areaIds,
          group: request.group,
        },
      },
    ],
    areaManagers: request.areaIds.map((areaId) => ({
      areaId,
      userId: target.userId,
      group: request.group,
    })),
  };
}

/** Makes a manager a member again. Their next manager request is refused (MAN-4). */
export function removeManager(
  admin: UserRecord,
  target: UserRecord,
  request: Remove,
  now: Date,
): UserChange {
  if (target.role !== 'MANAGER') {
    throw new DomainError('NOT_A_MANAGER', 'This person is not a manager');
  }
  const at = now.toISOString();
  return {
    previous: target,
    next: {
      ...target,
      role: 'MEMBER',
      managerOf: [],
      managerGroup: null,
      managerAppointedBy: null,
      managerAppointedAt: null,
    },
    history: [
      {
        sk: `${ROLE_SK_PREFIX}${at}`,
        data: {
          action: 'REMOVE',
          by: personRef(admin),
          at,
          reason: request.reason,
          areaIds: target.managerOf,
        },
      },
    ],
    areaManagers: target.managerOf.map((areaId) => ({
      areaId,
      userId: target.userId,
      group: null,
    })),
  };
}

/** Areas that will have fewer than two managers after the change (p1 doc §3.8 X-Warning). */
export function areasShortOfManagers(areas: AreaRecord[], change: UserChange): AreaId[] {
  return (change.areaManagers ?? [])
    .filter((areaChange) => {
      const area = areas.find((a) => a.areaId === areaChange.areaId);
      if (!area) return false;
      const managers = new Set(Object.keys(area.managers));
      if (areaChange.group === null) managers.delete(areaChange.userId);
      else managers.add(areaChange.userId);
      return managers.size < MIN_MANAGERS_PER_AREA;
    })
    .map((areaChange) => areaChange.areaId);
}

export function toManagerSummary(user: UserRecord): ManagerSummary {
  return {
    userId: user.userId,
    displayName: user.displayName,
    email: user.email,
    group: user.managerGroup ?? '',
    areaIds: user.managerOf,
    appointedBy: user.managerAppointedBy ?? { userId: '', displayName: '' },
    appointedAt: user.managerAppointedAt ?? user.createdAt,
    isAdmin: user.role === 'ADMIN',
  };
}
