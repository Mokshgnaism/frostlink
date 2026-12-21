// Builds the GET /me response from the stored profile (docs/api/p1-platform-auth.md §3.1). Owner: P1.
import {
  assertAccess,
  hasLiveApproval,
  profilePhotoPrefix,
  type AreaRecord,
  type UserRecord,
} from '@frostlink/backend';
import {
  APPROVAL_DAYS,
  DUTY_BASE_ROUNDING_DEGREES,
  DUTY_CELL_PRECISION,
  DomainError,
  dutyCellKey,
  geohashEncode,
  HOME_ROUNDING_DEGREES,
  roundLatLng,
  type Me,
  type UpdateMeRequest,
  type VolunteerSelf,
} from '@frostlink/shared';
import { identityView } from './identity.ts';

function volunteerView(user: UserRecord, now: Date): VolunteerSelf | null {
  if (user.volunteerStatus === 'NOT_APPLIED' || !user.applicationAreaId) return null;
  const approvalLive = hasLiveApproval(user, now);
  const onDuty =
    approvalLive && user.onDutyUntil !== null && Date.parse(user.onDutyUntil) > now.getTime();

  return {
    // An expired approval shows as APPLICANT (TRU-9).
    status: approvalLive ? user.volunteerStatus : 'APPLICANT',
    suspended: user.suspended,
    applicationAreaId: user.applicationAreaId,
    applicationSubmittedAt: user.applicationSubmittedAt ?? user.createdAt,
    approval:
      approvalLive && user.approvedBy && user.approvedAt && user.approvalExpiresAt
        ? {
            areaIds: user.approvalAreaIds,
            jobTypes: user.approvalJobTypes,
            approvedBy: user.approvedBy,
            approvedAt: user.approvedAt,
            expiresAt: user.approvalExpiresAt,
          }
        : null,
    preferences: { travelKm: user.travelKm, offersNow: user.offersNow },
    duty: {
      onDuty,
      until: onDuty ? user.onDutyUntil : null,
      base: onDuty ? user.dutyBase : null,
    },
    activeIncidentId: user.activeIncidentId,
    confirmedJobs: user.confirmedJobs,
    deliveryPartner: user.deliveryPartner,
  };
}

/** The signed-in user's own view of their profile. */
export function toMe(user: UserRecord, now: Date): Me {
  return {
    userId: user.userId,
    email: user.email,
    displayName: user.displayName,
    photoUrl: null, // signed by the handler (withPhotoUrl) when there is a photo
    fullName: user.fullName,
    permanentAddress: user.permanentAddress,
    currentAddress: user.currentAddress,
    country: user.country,
    gender: user.gender,
    // Verified = a government ID seen through DigiLocker (21 Dec).
    verified: user.identity !== null,
    identity: identityView(user),
    role: user.role,
    managerOf: user.managerOf,
    managerGroup: user.managerGroup,
    openReports: user.openReports,
    home: user.home,
    volunteer: volunteerView(user, now),
    createdAt: user.createdAt,
  };
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * PUT /me (VOL-1, VOL-2; p1 doc §3.2). Returns the updated profile; the caller saves it.
 * `_approvedAreas` is kept for callers; duty no longer depends on areas (21 Dec).
 */
export function updateMe(
  user: UserRecord,
  request: UpdateMeRequest,
  _approvedAreas: AreaRecord[],
  now: Date,
): UserRecord {
  const next: UserRecord = { ...user };
  if (request.displayName !== undefined) next.displayName = request.displayName;
  // Profile (21 Dec). A photo must be one this person uploaded through POST /photo-links.
  if (request.fullName !== undefined) next.fullName = request.fullName;
  if (request.permanentAddress !== undefined)
    next.permanentAddress = request.permanentAddress || null;
  if (request.currentAddress !== undefined) next.currentAddress = request.currentAddress || null;
  if (request.country !== undefined) next.country = request.country;
  if (request.gender !== undefined) next.gender = request.gender;
  if (request.photoKey !== undefined) {
    if (!request.photoKey.startsWith(profilePhotoPrefix(user.userId))) {
      throw new DomainError('VALIDATION_FAILED', 'Upload the photo first', {
        field: 'body.photoKey',
      });
    }
    next.photoKey = request.photoKey;
  }
  // Alerts near home are for every user, not only volunteers (HOM-1).
  if (request.home !== undefined) {
    next.home = request.home === null ? null : roundLatLng(request.home, HOME_ROUNDING_DEGREES);
  }

  if (request.preferences === undefined && request.duty === undefined) return next;
  // Preferences and duty are for live, unsuspended volunteers only (TRU-1).
  assertAccess(user, 'APPROVED_VOLUNTEER', now);

  const { travelKm, offersNow } = request.preferences ?? {};
  if (travelKm !== undefined) next.travelKm = travelKm;
  if (offersNow !== undefined) {
    const notApproved = offersNow.filter((job) => !user.approvalJobTypes.includes(job));
    if (notApproved.length > 0) {
      throw new DomainError('JOB_TYPE_NOT_APPROVED', 'Some job types are not approved', {
        field: 'body.preferences.offersNow',
        details: { notApproved },
      });
    }
    next.offersNow = [...new Set(offersNow)];
  }

  if (request.duty?.onDuty === true) {
    // 21 Dec, at the humans' request: FrostLink works anywhere, so duty is no longer tied to a
    // pilot area, and it stays on until the volunteer switches it off (or the approval ends).
    // The index key is the duty base's cell, so a search reads only the cells near a report.
    const base = roundLatLng(request.duty.base, DUTY_BASE_ROUNDING_DEGREES);
    next.onDutyUntil =
      user.approvalExpiresAt ??
      new Date(now.getTime() + APPROVAL_DAYS * 24 * HOUR_MS).toISOString();
    next.dutyArea = dutyCellKey(geohashEncode(base, DUTY_CELL_PRECISION));
    next.dutyBase = base;
  } else if (request.duty?.onDuty === false) {
    // Going off duty deletes the base (SAF-8) and leaves the byAreaDuty index (VOL-2).
    next.onDutyUntil = null;
    next.dutyArea = null;
    next.dutyBase = null;
  }
  return next;
}
