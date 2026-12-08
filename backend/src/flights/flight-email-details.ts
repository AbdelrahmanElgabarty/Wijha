import { Model } from 'mongoose';
import { EmailDetail, flightBookingDetails } from '../notifications';
import {
  FlightBookingLean,
  getFlightBookingSegments,
} from './schemas/flight-booking.schema';
import { Flight, FlightLean } from './schemas/flight.schema';

/**
 * The email details of a flight booking (reference, each flight with local times, passengers, cabin, total), with
 * its flights loaded in booking order. Never throws: the details only decorate an email, so a failed read leaves
 * them out (undefined) and the notification still goes out.
 */
export async function loadFlightBookingEmailDetails(
  flights: Model<Flight>,
  booking: FlightBookingLean,
  paidLabel?: string,
  extra: EmailDetail[] = [],
): Promise<EmailDetail[] | undefined> {
  try {
    const ids = getFlightBookingSegments(booking).map((segment) => segment.flightId.toString());
    const found = await flights
      .find({ _id: { $in: ids } })
      .lean<FlightLean[]>()
      .exec();
    const byId = new Map(found.map((flight) => [flight._id.toString(), flight]));
    const legs = ids.flatMap((id) => byId.get(id) ?? []);
    return [...flightBookingDetails(booking, legs, paidLabel), ...extra];
  } catch {
    return undefined;
  }
}
