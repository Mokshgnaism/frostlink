// Builds the GET /me response from the stored profile (docs/api/p1-platform-auth.md §3.1). Owner: P1.
import { hasLiveApproval, type UserRecord } from '@frostlink/backend';
import type { Me, VolunteerSelf } from '@frostlink/shared';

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
  };
}

/** The signed-in user's own view of their profile. */
export function toMe(user: UserRecord, now: Date): Me {
  return {
    userId: user.userId,
    email: user.email,
    displayName: user.displayName,
    photoUrl: null, // presigned profile photo links arrive with POST /photo-links (P2)
    role: user.role,
    managerOf: user.managerOf,
    managerGroup: user.managerGroup,
    openReports: user.openReports,
    volunteer: volunteerView(user, now),
    createdAt: user.createdAt,
  };
}
