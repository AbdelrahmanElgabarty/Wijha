import type { FlightBookingListItem } from '@/api/flightBookings';
import type { HotelBooking } from '@/api/hotelBookings';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import type { ItineraryBookingLink } from '../api';
import { formatCalendarDate } from '../format';

export type BookingType = ItineraryBookingLink['bookingType'];

/** One of my bookings that can be linked, as the picker and the list of links show it. */
export interface BookingChoice {
  type: BookingType;
  id: string;
  /** "Flight: MS777, CAI to JFK" or "Hotel: Nile Palace". */
  title: string;
  /** When it is, and what it cost. */
  detail: string;
}

export const choiceValue = (type: BookingType, id: string) => `${type}:${id}`;

export function parseChoiceValue(value: string): { type: BookingType; id: string } | null {
  const [type, ...rest] = value.split(':');
  const id = rest.join(':');
  return (type === 'FLIGHT' || type === 'HOTEL') && id ? { type, id } : null;
}

export function flightChoice(booking: FlightBookingListItem): BookingChoice {
  const { flight } = booking;
  return {
    type: 'FLIGHT',
    id: booking.id,
    title: `Flight: ${flight.flightNumber}, ${flight.departureAirport} to ${flight.arrivalAirport}${booking.segments.length > 1 ? ' and back' : ''}`,
    detail: `${formatInZone(flight.departureAt, flight.departureTimeZone, { dateOnly: true })} · ${formatMoney(booking.totalCents, booking.currency)}`,
  };
}

export function hotelChoice(booking: HotelBooking): BookingChoice {
  return {
    type: 'HOTEL',
    id: booking.id,
    title: `Hotel: ${booking.hotel.name}`,
    detail: `${formatCalendarDate(booking.checkIn)} to ${formatCalendarDate(booking.checkOut)} · ${formatMoney(booking.totalCents, booking.currency)}`,
  };
}

/** Only a confirmed booking can be linked (the backend answers 409 for any other), and each one only once. */
export function linkableChoices(
  flights: FlightBookingListItem[],
  hotels: HotelBooking[],
  links: ItineraryBookingLink[],
): BookingChoice[] {
  const linked = new Set(links.map((link) => choiceValue(link.bookingType, link.bookingId)));
  return [
    ...flights.filter((booking) => booking.status === 'CONFIRMED').map(flightChoice),
    ...hotels.filter((booking) => booking.status === 'CONFIRMED').map(hotelChoice),
  ].filter((choice) => !linked.has(choiceValue(choice.type, choice.id)));
}

/** The name of a linked booking, or a plain name when the booking is not among mine any more. */
export function linkTitle(
  link: ItineraryBookingLink,
  flights: FlightBookingListItem[],
  hotels: HotelBooking[],
): string {
  if (link.bookingType === 'FLIGHT') {
    const found = flights.find((booking) => booking.id === link.bookingId);
    return found ? flightChoice(found).title : 'Flight booking';
  }
  const found = hotels.find((booking) => booking.id === link.bookingId);
  return found ? hotelChoice(found).title : 'Hotel booking';
}
