// What people see: summaries, the detail with its timeline, the buttons they may press, and the
// lists (STA-1, STA-2, TRU-7). Never an exact location (SAF-3) or the reporter's name.
import {
  hasLiveApproval,
  type FundingRecord,
  type IncidentAggregate,
  type IncidentRecord,
  type UserRecord,
} from '@frostlink/backend';
import {
  DomainError,
  SEARCHING_STATES,
  roughDistanceM,
  type IncidentAction,
  type IncidentDetail,
  type IncidentSummary,
  type ListIncidentsQuery,
  type Page,
} from '@frostlink/shared';
import { canConfirm } from './outcome.ts';
import type { IncidentPorts } from './ports.ts';
import { findPlace, notFound } from './rules.ts';

export function toSummary(incident: IncidentRecord): IncidentSummary {
  return {
    incidentId: incident.incidentId,
    type: incident.type,
    category: incident.category,
    state: incident.state,
    areaId: incident.areaId,
    roundedLocation: incident.roundedLocation,
    sensitive: incident.sensitive,
    placesTotal: incident.placesTotal,
    placesTaken: incident.placesTaken,
    needBy: incident.needBy,
    unconfirmed: incident.unconfirmed,
    createdAt: incident.createdAt,
    updatedAt: incident.updatedAt,
    declinedCount: incident.declinedCount ?? 0,
  };
}

function isAreaManager(user: UserRecord, areaId: string): boolean {
  return user.role === 'ADMIN' || (user.role === 'MANAGER' && user.managerOf.includes(areaId));
}

/** Who may see an incident at all; everyone else gets 404 (docs/api/README.md §4.2). */
export function canSee(aggregate: IncidentAggregate, user: UserRecord, now: Date): boolean {
  const { incident } = aggregate;
  if (incident.reporterId === user.userId) return true;
  if (isAreaManager(user, incident.areaId)) return true;
  if (findPlace(aggregate, user.userId)) return true;
  if (aggregate.offers.some((offer) => offer.userId === user.userId)) return true;
  // Approved volunteers see their area's list (rounded), design §15 #6.
  return (
    hasLiveApproval(user, now) && !user.suspended && user.approvalAreaIds.includes(incident.areaId)
  );
}

/** The buttons to show; the server checks every one again when it is pressed. */
export function availableActions(aggregate: IncidentAggregate, user: UserRecord): IncidentAction[] {
  const { incident } = aggregate;
  const actions: IncidentAction[] = [];
  const place = findPlace(aggregate, user.userId);
  const offer = aggregate.offers.find((candidate) => candidate.userId === user.userId);
  const isHolding = place?.state === 'ASSIGNED' || place?.state === 'IN_PROGRESS';
  if (
    offer?.outcome === 'PENDING' &&
    !isHolding &&
    SEARCHING_STATES.includes(incident.state) &&
    incident.placesTaken < incident.placesTotal
  ) {
    actions.push('ACCEPT', 'DECLINE');
  }
  if (place?.state === 'ASSIGNED') actions.push('START', 'RELEASE');
  if (place?.state === 'IN_PROGRESS') {
    actions.push('CHECK_IN', 'RELEASE');
    if (incident.leadId === user.userId) actions.push('FINISH');
  }
  if (isHolding || isAreaManager(user, incident.areaId)) actions.push('VIEW_LOCATION');
  if (incident.state === 'AWAITING_CONFIRMATION' && canConfirm(aggregate, user)) {
    actions.push('CONFIRM');
  }
  if (
    incident.reporterId === user.userId &&
    (incident.state === 'OPEN' || incident.state === 'ASSIGNED')
  ) {
    actions.push('CANCEL');
  }
  return actions;
}

/**
 * GET /incidents/{id}: details, places (first names), my offer, buttons and the timeline.
 * `funding` is the helper paying for it, if any (21 Dec): that helper may follow the request's
 * status to record what they spent, but sees no location, not even the rounded one.
 */
export async function getIncidentDetail(
  ports: IncidentPorts,
  user: UserRecord,
  incidentId: string,
  now: Date,
  funding: FundingRecord | null = null,
): Promise<IncidentDetail> {
  const aggregate = await ports.incidents.get(incidentId);
  const isFunder = funding !== null && funding.helperId === user.userId;
  const visible = aggregate !== null && canSee(aggregate, user, now);
  if (!aggregate || (!visible && !isFunder)) throw notFound();
  const { incident } = aggregate;
  const timeline = await ports.incidents.timeline(incidentId);
  const offer = aggregate.offers.find((candidate) => candidate.userId === user.userId);
  return {
    ...toSummary(incident),
    roughDistanceM:
      offer?.distanceM !== undefined && offer.distanceM !== null
        ? roughDistanceM(offer.distanceM)
        : null,
    report: {
      quantity: incident.report.quantity,
      people: incident.report.people,
      description: incident.report.description,
      hurtOrTrapped: incident.report.hurtOrTrapped,
      stillHappening: incident.report.stillHappening,
    },
    places: aggregate.places
      .filter((place) => place.state !== 'RELEASED')
      .sort((a, b) => (a.takenAt < b.takenAt ? -1 : 1))
      .map((place) => ({
        displayName: place.displayName,
        approvedByGroup: place.approvedByGroup,
        state: place.state,
        isLead: incident.leadId === place.userId,
        eta: place.eta,
        isMe: place.userId === user.userId,
      })),
    outcome: incident.outcome
      ? {
          quantityDelivered: incident.outcome.quantityDelivered,
          hazardState: incident.outcome.hazardState,
          note: incident.outcome.note,
        }
      : null,
    ...(visible ? {} : { roundedLocation: null }),
    isReporter: incident.reporterId === user.userId,
    funding: funding
      ? {
          helper: funding.helper,
          item: funding.item,
          amount: funding.amount,
          currency: funding.currency,
          method: funding.method,
          state: funding.state,
          createdAt: funding.createdAt,
        }
      : null,
    isFunder,
    proof: null, // filled in by the handler (the caller's own delivery video)
    myOffer: offer ? { wave: offer.wave, sentAt: offer.sentAt, outcome: offer.outcome } : null,
    actions: availableActions(aggregate, user),
    // No actor IDs leave the server: the timeline says what and why, not who (SAF, TRU-7).
    timeline: timeline.map((event) => ({
      eventId: event.eventId,
      type: event.type,
      at: event.at,
      from: event.from,
      to: event.to,
      reason: event.reason,
      actorRole: event.actorRole,
    })),
  };
}

/** GET /incidents (STA-2): my reports, my offers, or my area's incidents. */
export async function listIncidents(
  ports: IncidentPorts,
  user: UserRecord,
  query: ListIncidentsQuery,
  now: Date,
): Promise<Page<IncidentSummary>> {
  let areaIds: string[] = [];
  if (query.view === 'AREA') {
    if (user.role === 'ADMIN') {
      areaIds = (await ports.areas.list()).map((area) => area.areaId);
    } else if (user.role === 'MANAGER') {
      areaIds = user.managerOf;
    } else if (hasLiveApproval(user, now) && !user.suspended) {
      areaIds = user.approvalAreaIds;
    } else {
      throw new DomainError('FORBIDDEN', 'Only approved volunteers and managers see area lists');
    }
  }
  const page = await ports.incidents.list({
    view: query.view,
    userId: user.userId,
    areaIds,
    limit: query.limit,
    ...(query.cursor ? { cursor: query.cursor } : {}),
    ...(query.state ? { state: query.state } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.category ? { category: query.category } : {}),
  });
  return {
    items: page.items.map((aggregate) => {
      const offer = aggregate.offers.find((candidate) => candidate.userId === user.userId);
      return {
        ...toSummary(aggregate.incident),
        ...(query.view === 'OFFERS'
          ? {
              roughDistanceM:
                offer?.distanceM !== undefined && offer.distanceM !== null
                  ? roughDistanceM(offer.distanceM)
                  : null,
              ...(offer ? { offerOutcome: offer.outcome } : {}),
            }
          : {}),
      };
    }),
    nextCursor: page.nextCursor,
  };
}
