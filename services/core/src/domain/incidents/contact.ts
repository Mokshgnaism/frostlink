// The delivery card (21 Dec, at the humans' request, Swiggy-style): who ordered, what, who is
// bringing it, and one masked number both sides call. Real phone numbers never leave the server:
// a call goes through Exotel, which rings the caller first and shows only FrostLink's number.
// Open to the reporter, the partner holding a place, and the area's managers; calls only between
// the reporter and the partner, and only from pick-up until delivery.
import type { CallMasker, IncidentAggregate, UserRecord, UserStore } from '@frostlink/backend';
import { DomainError, type DeliveryContact } from '@frostlink/shared';
import { notFound } from './rules.ts';

/** The phone number on an account (Cognito), read only to connect a masked call. */
export interface PhoneLookup {
  phoneOf(userId: string): Promise<string | null>;
}

export interface ContactPorts {
  incidents: { get(incidentId: string): Promise<IncidentAggregate | null> };
  users: Pick<UserStore, 'get'>;
  calls: CallMasker;
  phones: PhoneLookup;
}

const HELD = new Set(['ASSIGNED', 'IN_PROGRESS']);

function partnerPlace(aggregate: IncidentAggregate) {
  const held = aggregate.places.filter((place) => HELD.has(place.state));
  return (
    held.find((place) => place.userId === aggregate.incident.leadId) ??
    held.sort((a, b) => a.takenAt.localeCompare(b.takenAt))[0] ??
    null
  );
}

function roleOn(aggregate: IncidentAggregate, user: UserRecord) {
  const { incident } = aggregate;
  if (incident.reporterId === user.userId) return 'REPORTER' as const;
  const own = aggregate.places.find((place) => place.userId === user.userId);
  if (own && HELD.has(own.state)) return 'PARTNER' as const;
  if (
    user.role === 'ADMIN' ||
    (user.role === 'MANAGER' && user.managerOf.includes(incident.areaId))
  ) {
    return 'MANAGER' as const;
  }
  return null;
}

/** GET /incidents/{id}/contact */
export async function getDeliveryContact(
  ports: ContactPorts,
  user: UserRecord,
  incidentId: string,
): Promise<DeliveryContact> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  const role = roleOn(aggregate, user);
  if (!role) throw notFound();
  const { incident } = aggregate;
  const reporter = await ports.users.get(incident.reporterId);
  const place = partnerPlace(aggregate);
  const callNumber = await ports.calls.callerId();
  return {
    // First names only (TRU-7).
    reporter: { displayName: reporter?.displayName ?? '' },
    partner: place ? { displayName: place.displayName } : null,
    order: {
      category: incident.category,
      quantity: incident.report.quantity,
      people: incident.report.people,
    },
    callNumber,
    canCall:
      callNumber !== null && role !== 'MANAGER' && place !== null && HELD.has(incident.state),
  };
}

/** POST /incidents/{id}/call: the reporter calls the partner, or the partner the reporter. */
export async function placeMaskedCall(
  ports: ContactPorts,
  user: UserRecord,
  incidentId: string,
): Promise<void> {
  const aggregate = await ports.incidents.get(incidentId);
  if (!aggregate) throw notFound();
  const role = roleOn(aggregate, user);
  if (role !== 'REPORTER' && role !== 'PARTNER') throw notFound();
  const place = partnerPlace(aggregate);
  if (!place || !HELD.has(aggregate.incident.state)) {
    throw new DomainError('INVALID_STATE', 'Calls work from pick-up until delivery');
  }
  if ((await ports.calls.callerId()) === null) {
    throw new DomainError('CALLING_NOT_SET_UP', 'Calling is not set up yet');
  }
  const otherId = role === 'REPORTER' ? place.userId : aggregate.incident.reporterId;
  const [from, to] = await Promise.all([
    ports.phones.phoneOf(user.userId),
    ports.phones.phoneOf(otherId),
  ]);
  if (!from || !to) {
    throw new DomainError('NO_PHONE_NUMBER', 'A phone number is missing on one of the accounts', {
      details: { missing: !from ? 'YOURS' : 'THEIRS' },
    });
  }
  try {
    await ports.calls.connect(from, to);
  } catch {
    throw new DomainError('CALL_FAILED', 'The call could not be connected');
  }
}
