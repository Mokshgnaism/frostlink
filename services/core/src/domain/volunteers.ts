// Volunteer applications and manager decisions (TRU-1, TRU-2, TRU-3, TRU-9; p1 doc §3.3–3.6).
// Pure rules: each returns the UserChange to save. Owner: P1.
import {
  hasLiveApproval,
  type UserChange,
  type UserHistoryItem,
  type UserRecord,
} from '@frostlink/backend';
import {
  APPROVAL_DAYS,
  DomainError,
  type ApprovalRecord,
  type AreaId,
  type DecisionRecord,
  type VolunteerApplicationRequest,
  type VolunteerDecisionRequest,
  type VolunteerDetail,
  type VolunteerStatus,
  type VolunteerSummary,
} from '@frostlink/shared';
import { managesArea, personRef } from './areas.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export const APPLICATION_SK = 'APPLICATION';
export const APPROVAL_SK_PREFIX = 'APPROVAL#';
export const DECISION_SK_PREFIX = 'DECISION#';

/** Status as everyone should see it: an expired approval counts as APPLICANT again (TRU-9). */
export function effectiveStatus(user: UserRecord, now: Date): VolunteerStatus {
  if (user.volunteerStatus === 'APPROVED' || user.volunteerStatus === 'TRUSTED') {
    return hasLiveApproval(user, now) ? user.volunteerStatus : 'APPLICANT';
  }
  return user.volunteerStatus;
}

function offDuty(user: UserRecord): UserRecord {
  return { ...user, onDutyUntil: null, dutyArea: null, dutyBase: null };
}

/** POST /volunteer-applications: step 1 of approval. */
export function applyAsVolunteer(
  user: UserRecord,
  request: VolunteerApplicationRequest,
  now: Date,
): UserChange {
  if (user.volunteerStatus !== 'NOT_APPLIED') {
    throw new DomainError('ALREADY_APPLIED', 'You have already applied', {
      details: { current: effectiveStatus(user, now) },
    });
  }
  const at = now.toISOString();
  const next: UserRecord = {
    ...user,
    fullName: request.fullName,
    displayName: request.displayName,
    photoKey: request.photoKey,
    organisation: request.organisation,
    helpOffered: request.helpOffered,
    volunteerStatus: 'APPLICANT',
    suspended: false,
    applicationAreaId: request.areaId,
    applicationSubmittedAt: at,
  };
  return {
    previous: user,
    next,
    // One APPLICATION item; a re-application after a rejection replaces the profile fields and
    // keeps the old one under its date.
    history: [{ sk: `${APPLICATION_SK}#${at}`, data: { ...request, submittedAt: at } }],
  };
}

/** The areas a decision about this volunteer concerns: where they applied and where approved. */
function areasOf(target: UserRecord): AreaId[] {
  return [
    ...new Set([
      ...(target.applicationAreaId ? [target.applicationAreaId] : []),
      ...target.approvalAreaIds,
    ]),
  ];
}

/** Throws unless the actor may see and decide about this volunteer (TRU-2). */
export function assertCanManageVolunteer(actor: UserRecord, target: UserRecord): void {
  if (target.volunteerStatus === 'NOT_APPLIED' && target.approvalAreaIds.length === 0) {
    throw new DomainError('NOT_FOUND', 'No such volunteer');
  }
  if (!areasOf(target).some((areaId) => managesArea(actor, areaId))) {
    throw new DomainError('NOT_AREA_MANAGER', "You don't manage this volunteer's area");
  }
}

function invalidState(target: UserRecord, now: Date): DomainError {
  return new DomainError('INVALID_STATE', 'Not allowed from the current status', {
    details: { current: target.suspended ? 'SUSPENDED' : effectiveStatus(target, now) },
  });
}

/** POST /manager/volunteers/{userId}/decision (TRU-2, TRU-3, MAN-3). */
export function decideOnVolunteer(
  actor: UserRecord,
  target: UserRecord,
  request: VolunteerDecisionRequest,
  now: Date,
): UserChange {
  if (actor.userId === target.userId) {
    throw new DomainError('CANNOT_DECIDE_OWN_APPLICATION', 'You cannot decide about yourself');
  }
  assertCanManageVolunteer(actor, target);

  const at = now.toISOString();
  const by = personRef(actor);
  const status = effectiveStatus(target, now);
  const decision: DecisionRecord = { action: request.action, by, at, reason: request.reason };
  const history: UserHistoryItem[] = [{ sk: `${DECISION_SK_PREFIX}${at}`, data: { ...decision } }];
  let next: UserRecord;

  switch (request.action) {
    case 'APPROVE': {
      const reapproval = (status === 'APPROVED' || status === 'TRUSTED') && target.suspended;
      if (status !== 'APPLICANT' && !reapproval) throw invalidState(target, now);
      const notManaged = request.areaIds.filter((areaId) => !managesArea(actor, areaId));
      if (notManaged.length > 0) {
        throw new DomainError('NOT_AREA_MANAGER', "You don't manage every area you approved", {
          field: 'body.areaIds',
          details: { notManaged },
        });
      }
      const expiresAt = new Date(now.getTime() + APPROVAL_DAYS * DAY_MS).toISOString();
      const approval: ApprovalRecord = {
        approvedBy: by,
        approvedAt: at,
        meetingMode: request.meetingMode,
        idTypeChecked: request.idTypeChecked,
        reference: request.reference,
        areaIds: request.areaIds,
        jobTypes: request.jobTypes,
        level: 'APPROVED',
        expiresAt,
      };
      history.push({ sk: `${APPROVAL_SK_PREFIX}${at}`, data: { ...approval } });
      next = {
        ...offDuty(target),
        volunteerStatus: 'APPROVED',
        suspended: false,
        approvalAreaIds: request.areaIds,
        approvalJobTypes: request.jobTypes,
        approvedBy: { ...by, group: actor.managerGroup ?? '' },
        approvedAt: at,
        approvalExpiresAt: expiresAt,
        offersNow: target.offersNow.filter((job) => request.jobTypes.includes(job)),
      };
      break;
    }
    case 'MAKE_TRUSTED':
      if (status !== 'APPROVED' || target.suspended) throw invalidState(target, now);
      next = { ...target, volunteerStatus: 'TRUSTED' };
      break;
    case 'REJECT':
      if (status !== 'APPLICANT' || target.suspended) throw invalidState(target, now);
      next = {
        ...offDuty(target),
        volunteerStatus: 'NOT_APPLIED',
        approvalAreaIds: [],
        approvalJobTypes: [],
        approvedBy: null,
        approvedAt: null,
        approvalExpiresAt: null,
        offersNow: [],
        deliveryPartner: false,
      };
      break;
    case 'SUSPEND':
      if ((status !== 'APPROVED' && status !== 'TRUSTED') || target.suspended) {
        throw invalidState(target, now);
      }
      // Off duty at once, so no new offers. Returning a held place needs P2's returnPlace().
      next = { ...offDuty(target), suspended: true };
      break;
    // 21 Dec: only delivery partners are offered deliveries and see Orders.
    case 'MAKE_DELIVERY_PARTNER':
      if ((status !== 'APPROVED' && status !== 'TRUSTED') || target.suspended) {
        throw invalidState(target, now);
      }
      next = { ...target, deliveryPartner: true };
      break;
    case 'REMOVE_DELIVERY_PARTNER':
      next = { ...target, deliveryPartner: false };
      break;
  }
  return { previous: target, next, history };
}

/** A row in the manager's list (p1 doc §3.4). */
export function toVolunteerSummary(user: UserRecord, now: Date): VolunteerSummary {
  const status = effectiveStatus(user, now);
  return {
    userId: user.userId,
    fullName: user.fullName ?? '',
    displayName: user.displayName ?? '',
    photoUrl: null,
    organisation: user.organisation ?? '',
    areaId: user.applicationAreaId ?? user.approvalAreaIds[0] ?? '',
    status: status === 'NOT_APPLIED' ? 'APPLICANT' : status,
    suspended: user.suspended,
    helpOffered: user.helpOffered,
    submittedAt: user.applicationSubmittedAt ?? user.createdAt,
    approvalExpiresAt: hasLiveApproval(user, now) ? user.approvalExpiresAt : null,
    confirmedJobs: user.confirmedJobs,
    deliveryPartner: user.deliveryPartner,
  };
}

function newestFirst(items: UserHistoryItem[], prefix: string): UserHistoryItem[] {
  return items
    .filter((item) => item.sk.startsWith(prefix))
    .sort((a, b) => b.sk.localeCompare(a.sk));
}

/** Everything a manager needs before deciding (p1 doc §3.5). */
export function toVolunteerDetail(
  user: UserRecord,
  history: UserHistoryItem[],
  now: Date,
): VolunteerDetail {
  const latestApplication = newestFirst(history, APPLICATION_SK)[0]?.data ?? {};
  const application = { ...latestApplication } as Record<string, unknown>;
  delete application.photoKey;
  delete application.submittedAt;
  return {
    ...toVolunteerSummary(user, now),
    application: application as unknown as VolunteerDetail['application'],
    approvals: newestFirst(history, APPROVAL_SK_PREFIX).map(
      (item) => item.data as unknown as ApprovalRecord,
    ),
    decisions: newestFirst(history, DECISION_SK_PREFIX).map(
      (item) => item.data as unknown as DecisionRecord,
    ),
  };
}
