// Who may call what. Decided from the stored user, never from the token (TRU-4, MAN-4).
import { DomainError } from '@frostlink/shared';
import type { UserRecord } from './user-record.ts';

export const AUTH_LEVELS = ['ANY', 'APPROVED_VOLUNTEER', 'MANAGER', 'ADMIN'] as const;
export type AuthLevel = (typeof AUTH_LEVELS)[number];

/** True while an approval exists and has not passed its 90-day expiry (TRU-9). */
export function hasLiveApproval(user: UserRecord, now: Date): boolean {
  return (
    (user.volunteerStatus === 'APPROVED' || user.volunteerStatus === 'TRUSTED') &&
    user.approvalExpiresAt !== null &&
    Date.parse(user.approvalExpiresAt) > now.getTime()
  );
}

/** Throws a 403 DomainError unless the user meets the level. */
export function assertAccess(user: UserRecord, level: AuthLevel, now: Date): void {
  switch (level) {
    case 'ANY':
      return;
    case 'APPROVED_VOLUNTEER':
      if (user.suspended) {
        throw new DomainError('ACCOUNT_SUSPENDED', 'This volunteer account is suspended');
      }
      if (user.volunteerStatus !== 'APPROVED' && user.volunteerStatus !== 'TRUSTED') {
        throw new DomainError('NOT_A_VOLUNTEER', 'Only approved volunteers can do this');
      }
      if (!hasLiveApproval(user, now)) {
        throw new DomainError('APPROVAL_EXPIRED', 'Volunteer approval has expired');
      }
      return;
    case 'MANAGER':
      if (user.role !== 'MANAGER' && user.role !== 'ADMIN') {
        throw new DomainError('FORBIDDEN', 'Only managers can do this');
      }
      return;
    case 'ADMIN':
      if (user.role !== 'ADMIN') {
        throw new DomainError('FORBIDDEN', 'Only the admin can do this');
      }
      return;
  }
}
