import { FlightBookingSegment } from '../schemas/flight-booking.schema';
import { bookingTotalCents, childFareRuleOf, PassengerCountsInput } from './booking-price';

/**
 * FLT-27: what the replacement flight would cost with the booking's existing passengers and the
 * baggage fees already stored on the segment. The equal-fare route only accepts this total when it
 * equals the booking's current total, so baggage is never silently dropped or repriced.
 * Children are priced under the rule the booking was made with (see ChildFareRule): a booking from before the
 * half child fare keeps paying the full fare for its children on the new flight too, so the difference is only
 * the change of cabin fare.
 */
export function replacementTotalCents(
  segment: Pick<FlightBookingSegment, 'baggageFeeCents' | 'childFareCents'>,
  farePerPassengerCents: number,
  passengerCounts: PassengerCountsInput,
): number {
  return bookingTotalCents(
    farePerPassengerCents,
    passengerCounts,
    segment.baggageFeeCents,
    childFareRuleOf(segment),
  );
}

/** Positive means the replacement costs more, zero means the fare is unchanged. */
export function fareDifferenceCents(
  currentTotalCents: number,
  replacementTotalCents: number,
): number {
  return replacementTotalCents - currentTotalCents;
}
