// Orders for delivery partners (21 Dec, at the humans' request): the help requests the engine
// offered them. "Current" orders are still open and not yet picked up; picking one up is the
// engine's accept, after which it moves to "Picked up". Only rounded distances (SAF-3).
import { SEARCHING_STATES, type IncidentSummary } from '@frostlink/shared';
import { useIncidents } from './incident-queries.ts';
import { useMe } from './queries.ts';

/** Approved delivery partners only; managers and the admin have their own tools. */
export function useIsDeliveryPartner(): boolean {
  const me = useMe();
  const status = me.data?.volunteer?.status;
  const role = me.data?.role;
  // 21 Dec: only volunteers a manager made delivery partners get Orders and order pop-ups.
  return (
    (status === 'APPROVED' || status === 'TRUSTED') &&
    me.data?.volunteer?.deliveryPartner === true &&
    role !== 'MANAGER' &&
    role !== 'ADMIN'
  );
}

export function isCurrentOrder(order: IncidentSummary): boolean {
  return (
    order.type === 'HELP' &&
    (order.offerOutcome ?? 'PENDING') === 'PENDING' &&
    SEARCHING_STATES.includes(order.state) &&
    order.placesTaken < order.placesTotal
  );
}

export function isPickedOrder(order: IncidentSummary): boolean {
  return order.type === 'HELP' && order.offerOutcome === 'ACCEPTED';
}

export function useOrders() {
  const partner = useIsDeliveryPartner();
  const offers = useIncidents('OFFERS', partner);
  const items = offers.data?.items ?? [];
  return {
    partner,
    query: offers,
    current: items.filter(isCurrentOrder),
    picked: items.filter(isPickedOrder),
  };
}
