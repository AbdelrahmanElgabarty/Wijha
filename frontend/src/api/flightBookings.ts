import { api } from '@/lib/api';
import { withQuery } from './types';
import type { BodyOf, QueryOf, ResponseOf, Schema } from './types';

/**
 * FLT-19 / FLT-21 / FLT-22: creating a flight booking.
 *
 * `POST /api/flight-bookings` holds the seats and stores the passenger and baggage details. The answer
 * already contains the hold expiry, the total and the booking id the checkout page needs.
 */
export type CreateFlightBookingBody = BodyOf<'/api/flight-bookings', 'post'>;
export type FlightBooking = ResponseOf<'/api/flight-bookings', 'post'>;
export type BookingPassenger = Schema<'BookingPassengerDto'>;
export type ExtraBag = Schema<'ExtraBagDto'>;
export type FlightBookingsQuery = QueryOf<'/api/flight-bookings'>;
export type FlightBookingsPage = ResponseOf<'/api/flight-bookings'>;
export type FlightBookingListItem = Schema<'FlightBookingListRowDto'>;
export type FlightBookingGroup = FlightBookingListItem['group'];
export type FlightBookingDetails = ResponseOf<'/api/flight-bookings/{id}'>;
export type FlightBookingCancellationBody = BodyOf<'/api/flight-bookings/{id}/cancel', 'post'>;
export type FlightBookingCancellation = ResponseOf<'/api/flight-bookings/{id}/cancel', 'post'>;
export type FlightBookingSeatMapQuery = QueryOf<'/api/flight-bookings/{id}/seat-map'>;
export type FlightBookingSeatMap = ResponseOf<'/api/flight-bookings/{id}/seat-map'>;
export type FlightBookingSeatSelectionBody = BodyOf<'/api/flight-bookings/{id}/seat', 'patch'>;
export type FlightBookingSeatSelection = ResponseOf<'/api/flight-bookings/{id}/seat', 'patch'>;

export const flightBookingsListKey = (query?: FlightBookingsQuery) => withQuery('/api/flight-bookings', query);
export const flightBookingKey = (id: string) => `/api/flight-bookings/${encodeURIComponent(id)}`;
export const flightBookingETicketPath = (id: string) => `${flightBookingKey(id)}/e-ticket`;
export const flightBookingCancellationKey = (id: string) => `${flightBookingKey(id)}/cancel`;
export const flightBookingSeatMapKey = (id: string, query: FlightBookingSeatMapQuery = {}) =>
  withQuery(`${flightBookingKey(id)}/seat-map`, query);
export const flightBookingSeatSelectionKey = (id: string) => `${flightBookingKey(id)}/seat`;
export const flightBookingChangeKey = (id: string) => `${flightBookingKey(id)}/change-flight`;
export type FlightBookingChangeBody = BodyOf<'/api/flight-bookings/{id}/change-flight', 'patch'>;

export type FlightBookingChange = ResponseOf<'/api/flight-bookings/{id}/change-flight', 'patch'>;

/** FLT-27: what moving a confirmed one-way booking to `flightId` would cost or give back. Changes nothing. */
export function previewFlightChange(id: string, flightId: string): Promise<FlightBookingChange> {
  const body: FlightBookingChangeBody = { flightId, confirm: false };
  return api<FlightBookingChange>(flightBookingChangeKey(id), { method: 'PATCH', body });
}

/**
 * FLT-27: move a confirmed one-way booking to another flight of the same airline, route and cabin.
 * `expectedDifferenceCents` is the previewed difference (0 for the same fare); a higher fare answers
 * PAYMENT_REQUIRED with the payment to confirm, a lower fare is refunded and answers CHANGED.
 */
export function changeFlightBooking(id: string, flightId: string, expectedDifferenceCents = 0): Promise<FlightBookingChange> {
  const body: FlightBookingChangeBody = { flightId, confirm: true, expectedDifferenceCents };
  return api<FlightBookingChange>(flightBookingChangeKey(id), { method: 'PATCH', body });
}

export function listFlightBookings(query: FlightBookingsQuery = {}): Promise<FlightBookingsPage> {
  return api<FlightBookingsPage>(flightBookingsListKey(query));
}

export function getFlightBooking(id: string): Promise<FlightBookingDetails> {
  return api<FlightBookingDetails>(flightBookingKey(id));
}

export function previewFlightBookingCancellation(id: string): Promise<FlightBookingCancellation> {
  const body: FlightBookingCancellationBody = { confirm: false };
  return api<FlightBookingCancellation>(flightBookingCancellationKey(id), { method: 'POST', body });
}

export function cancelFlightBooking(
  id: string,
  expectedRefundAmountCents: number,
): Promise<FlightBookingCancellation> {
  const body: FlightBookingCancellationBody = { confirm: true, expectedRefundAmountCents };
  return api<FlightBookingCancellation>(flightBookingCancellationKey(id), { method: 'POST', body });
}

export function selectFlightBookingSeat(
  id: string,
  body: FlightBookingSeatSelectionBody,
): Promise<FlightBookingSeatSelection> {
  return api<FlightBookingSeatSelection>(flightBookingSeatSelectionKey(id), { method: 'PATCH', body });
}

/** Search a traveler's paginated list only when the direct detail endpoint says the booking is closed. */
export async function findFlightBookingInPages<T extends { id: string }>(
  id: string,
  getPage: (page: number) => Promise<{ items: T[]; totalPages: number }>,
): Promise<T | undefined> {
  let totalPages = 1;
  for (let page = 1; page <= totalPages; page += 1) {
    const result = await getPage(page);
    if (!Number.isSafeInteger(result.totalPages) || result.totalPages < 0 || !Array.isArray(result.items)) {
      throw new TypeError('The flight booking list returned an invalid page.');
    }
    const booking = result.items.find((item) => item.id === id);
    if (booking) return booking;
    totalPages = result.totalPages;
  }
  return undefined;
}

/** POST /api/flight-bookings (role USER, verified email). */
export function createFlightBooking(body: CreateFlightBookingBody): Promise<FlightBooking> {
  return api<FlightBooking>('/api/flight-bookings', { method: 'POST', body });
}
