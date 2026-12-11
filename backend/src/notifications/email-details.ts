import { CabinClass, utcToLocal } from '../common';
import { formatMoney } from '../payments/money/money.util';

/**
 * The label / value rows a notification email shows in its shaded details box (Ahmed, 2026-12-08: "add the real
 * details to the emails"). Only the email shows them; the in-app notification keeps its one-line message. Pure
 * formatting: the callers load the booking, the flights or the hotel and pass them in. The email layout escapes
 * every value.
 */
export interface EmailDetail {
  label: string;
  value: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** `2026-12-20` as `Sun, 20 Dec 2026`. Anything that is not a date comes back unchanged. */
export function formatEmailDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const [, y, m, d] = match;
  const weekday = WEEKDAYS[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()];
  return `${weekday}, ${+d} ${MONTHS[+m - 1]} ${y}`;
}

/** A UTC instant as local time at an airport: `Sun, 20 Dec 2026, 10:30 (CAI local time)`. */
export function formatAirportTime(instant: Date, timeZone: string, airport: string): string {
  const local = utcToLocal(instant, timeZone);
  return `${formatEmailDate(local.slice(0, 10))}, ${local.slice(11, 16)} (${airport} local time)`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** `2 adults, 1 child`. Zero counts are left out. */
export function formatPassengerCounts(counts: { adults: number; children: number; infants: number }): string {
  const parts = [
    counts.adults > 0 ? plural(counts.adults, 'adult', 'adults') : '',
    counts.children > 0 ? plural(counts.children, 'child', 'children') : '',
    counts.infants > 0 ? plural(counts.infants, 'infant', 'infants') : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '–';
}

const CABIN_LABELS: Record<string, string> = {
  [CabinClass.ECONOMY]: 'Economy',
  [CabinClass.PREMIUM_ECONOMY]: 'Premium economy',
  [CabinClass.BUSINESS]: 'Business',
  [CabinClass.FIRST]: 'First',
};

/** The parts of a flight the details need. `FlightLean` fits. */
export interface EmailFlight {
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureAt: Date;
  arrivalAt: Date;
  departureTimeZone: string;
  arrivalTimeZone: string;
}

/** Final test: a flight's time in the air, `3 h 20 min` (or `45 min`). Empty for unreadable or negative times. */
export function formatFlightDuration(departureAt: Date, arrivalAt: Date): string {
  const minutes = Math.round((new Date(arrivalAt).getTime() - new Date(departureAt).getTime()) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 0) return '';
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
}

/**
 * Final test: `+1 day` when the flight lands on a later LOCAL date than it left (each date in its own airport's
 * zone), so "23:10 → 06:40" is not read as a same-day arrival. Empty for a same-day arrival.
 */
export function arrivalDayMark(flight: Pick<EmailFlight, 'departureAt' | 'arrivalAt' | 'departureTimeZone' | 'arrivalTimeZone'>): string {
  const from = utcToLocal(flight.departureAt, flight.departureTimeZone).slice(0, 10);
  const to = utcToLocal(flight.arrivalAt, flight.arrivalTimeZone).slice(0, 10);
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
  if (!Number.isFinite(days) || days === 0) return '';
  return `${days > 0 ? '+' : ''}${days} day${Math.abs(days) === 1 ? '' : 's'}`;
}

/** One flight: number and route, then departure and arrival in the airports' local time. `prefix` names the leg ("Outbound "). */
export function flightDetails(flight: EmailFlight, prefix = ''): EmailDetail[] {
  const label = (word: string) => (prefix ? `${prefix}${word.toLowerCase()}` : word);
  const mark = arrivalDayMark(flight);
  const duration = formatFlightDuration(flight.departureAt, flight.arrivalAt);
  return [
    { label: label('Flight'), value: `${flight.flightNumber}, ${flight.departureAirport} → ${flight.arrivalAirport}` },
    { label: label('Departs'), value: formatAirportTime(flight.departureAt, flight.departureTimeZone, flight.departureAirport) },
    {
      label: label('Arrives'),
      value: `${formatAirportTime(flight.arrivalAt, flight.arrivalTimeZone, flight.arrivalAirport)}${mark ? ` ${mark}` : ''}`,
    },
    ...(duration ? [{ label: label('Flight time'), value: duration }] : []),
  ];
}

/**
 * A flight booking: reference, each flight in order (Outbound / Return for a round trip), passengers, cabin and
 * the total. `paidLabel` names the total ("Total paid" once paid).
 */
export function flightBookingDetails(
  booking: {
    bookingReference?: string;
    cabinClass: string;
    passengerCounts: { adults: number; children: number; infants: number };
    totalCents: number;
    currency: string;
  },
  flights: EmailFlight[],
  paidLabel = 'Total paid',
): EmailDetail[] {
  const legs =
    flights.length === 2
      ? [...flightDetails(flights[0], 'Outbound '), ...flightDetails(flights[1], 'Return ')]
      : flights.flatMap((flight, index) => flightDetails(flight, flights.length > 1 ? `Leg ${index + 1} ` : ''));
  return [
    ...(booking.bookingReference ? [{ label: 'Booking reference', value: booking.bookingReference }] : []),
    ...legs,
    { label: 'Passengers', value: formatPassengerCounts(booking.passengerCounts) },
    { label: 'Cabin', value: CABIN_LABELS[booking.cabinClass] ?? booking.cabinClass },
    { label: paidLabel, value: formatMoney(booking.totalCents, booking.currency) },
  ];
}

/** A hotel reservation: reference, hotel, city, dates and nights, rooms, guests and the total. */
export function hotelBookingDetails(
  booking: {
    bookingReference?: string;
    checkIn: string;
    checkOut: string;
    nights: number;
    rooms: { name: string; adults: number; children: number }[];
    totalCents: number;
    currency: string;
  },
  hotel: { name: string; cityName: string | null } | null,
  paidLabel = 'Total paid',
): EmailDetail[] {
  const adults = booking.rooms.reduce((sum, room) => sum + room.adults, 0);
  const children = booking.rooms.reduce((sum, room) => sum + room.children, 0);
  const roomNames = new Map<string, number>();
  for (const room of booking.rooms) roomNames.set(room.name, (roomNames.get(room.name) ?? 0) + 1);
  return [
    ...(booking.bookingReference ? [{ label: 'Booking reference', value: booking.bookingReference }] : []),
    ...(hotel ? [{ label: 'Hotel', value: hotel.name }] : []),
    ...(hotel?.cityName ? [{ label: 'City', value: hotel.cityName }] : []),
    { label: 'Check-in', value: formatEmailDate(booking.checkIn) },
    { label: 'Check-out', value: `${formatEmailDate(booking.checkOut)} (${plural(booking.nights, 'night', 'nights')})` },
    {
      label: 'Rooms',
      value: [...roomNames].map(([name, count]) => (count > 1 ? `${count} × ${name}` : name)).join(', '),
    },
    {
      label: 'Guests',
      value: [plural(adults, 'adult', 'adults'), ...(children > 0 ? [plural(children, 'child', 'children')] : [])].join(', '),
    },
    { label: paidLabel, value: formatMoney(booking.totalCents, booking.currency) },
  ];
}

/** What happens to the money of a cancelled booking: the refund amount, or that there is none. */
export function cancellationRefundDetail(refundCents: number | undefined, currency: string): EmailDetail {
  return {
    label: 'Refund',
    value:
      refundCents && refundCents > 0
        ? `${formatMoney(refundCents, currency)} (a separate email confirms when it is sent)`
        : 'No refund under the cancellation policy',
  };
}
