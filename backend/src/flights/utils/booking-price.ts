import { CHILD_FARE_PERCENT, INFANT_FARE_PERCENT } from '../../common';

export interface PassengerCountsInput {
  adults: number;
  children: number;
  infants: number;
}

/** Seats needed: adults and children. Infants take no seat (FLT-22). */
export function seatsNeeded(counts: PassengerCountsInput): number {
  return counts.adults + counts.children;
}

/** An infant pays INFANT_FARE_PERCENT of the cabin fare, rounded to the nearest cent. */
export function infantFareCents(farePerPassengerCents: number): number {
  return Math.round((farePerPassengerCents * INFANT_FARE_PERCENT) / 100);
}

/** A child (2-11) pays CHILD_FARE_PERCENT of the cabin fare, rounded to the nearest cent (Q1, FLT-12(b) spec change). */
export function childFareCents(farePerPassengerCents: number): number {
  return Math.round((farePerPassengerCents * CHILD_FARE_PERCENT) / 100);
}

/**
 * How a booking prices its children. `HALF` is the rule since Q1. `FULL` is the rule bookings were made under before
 * it (they have no stored child fare): a child paid the full cabin fare. A booking keeps its rule for its whole life,
 * including a FLT-27 flight change, so changing flight never reprices its children.
 */
export type ChildFareRule = 'HALF' | 'FULL';

/** The rule a stored booking or segment was made under: one with a stored child fare is HALF. */
export function childFareRuleOf(stored: { childFareCents?: number | null }): ChildFareRule {
  return typeof stored.childFareCents === 'number' ? 'HALF' : 'FULL';
}

/** The fare of one child under a rule. */
export function childFareUnder(rule: ChildFareRule, farePerPassengerCents: number): number {
  return rule === 'HALF' ? childFareCents(farePerPassengerCents) : farePerPassengerCents;
}

/** Total to pay in integer cents (never floats), including any FLT-19 baggage fee. */
export function bookingTotalCents(
  farePerPassengerCents: number,
  counts: PassengerCountsInput,
  baggageFeeCents = 0,
  rule: ChildFareRule = 'HALF',
): number {
  return (
    counts.adults * farePerPassengerCents +
    counts.children * childFareUnder(rule, farePerPassengerCents) +
    counts.infants * infantFareCents(farePerPassengerCents) +
    baggageFeeCents
  );
}
