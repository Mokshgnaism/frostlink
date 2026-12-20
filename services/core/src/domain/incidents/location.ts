// GET /incidents/{id}/location: the only route that returns an exact location to a person
// (design §6.7; TRU-4, TRU-5, TRU-6, SAF-3). Four checks, with fresh reads, then an access-log
// entry written BEFORE the point is returned: if the log fails, the request fails (fail closed).
import {
  hasLiveApproval,
  type AccessLogWriter,
  type IncidentStore,
  type SecureLocationReader,
  type UserRecord,
} from '@frostlink/backend';
import { DomainError, type ExactLocation } from '@frostlink/shared';
import { findPlace, hasTrustedHolder, heldPlaces, notFound } from './rules.ts';

/** Wired only into the location function: no other function may read SecureLocations (rule 2). */
export interface LocationPorts {
  incidents: IncidentStore;
  locations: SecureLocationReader;
  accessLog: AccessLogWriter;
}

function closed(check: string): DomainError {
  return new DomainError('LOCATION_CLOSED', `The exact location is not open to you (${check})`, {
    details: { check },
  });
}

export async function getExactLocation(
  ports: LocationPorts,
  user: UserRecord,
  incidentId: string,
  now: Date,
): Promise<ExactLocation> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  const { incident } = aggregate;
  const isManager =
    user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(incident.areaId));

  if (!isManager) {
    // 1. Account: exists (withApi), not suspended, approval unexpired (TRU-4, TRU-9).
    if (user.suspended) throw new DomainError('ACCOUNT_SUSPENDED', 'This account is suspended');
    if (!hasLiveApproval(user, now)) throw closed('ACCOUNT');
    // 2. Place: the caller holds a place on this incident.
    const place = findPlace(aggregate, user.userId);
    if (place?.state !== 'ASSIGNED' && place?.state !== 'IN_PROGRESS') throw closed('PLACE');
    // 3. Incident: assigned or in progress.
    if (incident.state !== 'ASSIGNED' && incident.state !== 'IN_PROGRESS') {
      throw closed('INCIDENT');
    }
    // 4. Sensitive release (TRU-6): two places held, one by a Trusted volunteer, and a manager's
    //    release recorded.
    if (incident.sensitive) {
      const isReleased =
        heldPlaces(aggregate.places).length >= 2 &&
        hasTrustedHolder(aggregate.places) &&
        incident.locationRelease !== null;
      if (!isReleased) throw closed('SENSITIVE_RELEASE');
    }
  }

  const location = await ports.locations.getLocation(incidentId);
  if (!location) throw notFound();
  // Logged first; no location in the log, only who, when and why (TRU-5).
  await ports.accessLog.logAccess({
    incidentId,
    viewerId: user.userId,
    viewerRole: user.role === 'ADMIN' ? 'ADMIN' : isManager ? 'MANAGER' : 'VOLUNTEER',
    reason: isManager ? 'MANAGER_REVIEW' : 'HOLDS_PLACE',
    at: now.toISOString(),
  });
  return {
    point: location.point,
    accuracyM: location.accuracyM,
    landmark: location.landmark,
    meetingPoint: location.meetingPoint,
    reporterStaying: location.reporterStaying,
  };
}
