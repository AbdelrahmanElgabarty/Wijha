'use client';

import { useState, type FormEvent } from 'react';
import { changeFlightBooking, type FlightBookingDetails } from '@/api/flightBookings';
import { flightSearchKey, isRoundTripResponse, type FlightSearchItem, type FlightSearchResponse } from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError } from '@/lib/apiError';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { CABIN_LABELS } from '../searchParams';
import styles from './flight-bookings.module.css';

type Segment = FlightBookingDetails['segments'][number];

/** The local calendar date of a local ISO time such as 2027-01-10T14:30:00+02:00. */
const localDate = (local: string) => local.slice(0, 10);

/** FLT-27 allows a flight of the same airline and cabin, with seats for everyone and the same fare (no difference to pay or refund). */
export function splitCandidates(items: FlightSearchItem[], segment: Segment) {
  const sameAirline = items.filter((item) => item.airline.id === segment.flight.airlineId && item.id !== segment.flightId);
  const cabinOf = (item: FlightSearchItem) => item.cabins.find((cabin) => cabin.cabinClass === segment.cabinClass);
  const allowed = sameAirline.filter((item) => {
    const cabin = cabinOf(item);
    return cabin !== undefined && cabin.priceCents === segment.farePerPassengerCents && cabin.availableSeats >= segment.seats;
  });
  return { allowed, otherFare: sameAirline.length - allowed.length };
}

/**
 * FLT-27 (row 30): move a confirmed one-way booking to another flight of the same airline on the same route and
 * cabin, at the same fare. Shown only while the booked flight has not departed. The backend checks every rule
 * again; its answer (for example a fare that changed meanwhile) is shown as it comes.
 */
export function FlightChangePanel({ id, booking, onChanged, now: nowProp }: {
  id: string;
  booking: FlightBookingDetails;
  onChanged: (updated: FlightBookingDetails) => void;
  now?: number;
}) {
  const segment = booking.segments.length === 1 ? booking.segments[0] : undefined;
  // Read once when the panel first shows (a clock read during render is not allowed).
  const [now] = useState(() => nowProp ?? Date.now());
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(segment ? localDate(segment.flight.departureLocal) : '');
  const [searchedDate, setSearchedDate] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();
  const seats = segment?.seats ?? 1;
  const key = segment && searchedDate ? flightSearchKey({
    departureAirport: segment.flight.departureAirport,
    arrivalAirport: segment.flight.arrivalAirport,
    departureDate: searchedDate,
    passengers: seats,
    cabinClass: segment.cabinClass,
    limit: 50,
  }) : null;
  const results = useApi<FlightSearchResponse>(key);

  if (booking.status !== 'CONFIRMED' || !segment) return null;
  if (new Date(segment.flight.departureAt).getTime() <= now) return null;

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) setSearchedDate(date);
  }

  async function move(flight: FlightSearchItem) {
    const when = formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true });
    try {
      await confirm({
        title: `Move to ${flight.flightNumber}?`,
        message: `Your booking moves to ${flight.flightNumber} on ${when}, at the same fare. The passengers, reference and payment stay the same. Seats chosen on the current flight are released, so choose them again afterwards.`,
        confirmLabel: 'Change flight',
        onConfirm: async () => {
          const updated = await changeFlightBooking(id, flight.id);
          onChanged(updated);
          setOpen(false);
          setSearchedDate(null);
          toast.success(`Your booking is now on ${flight.flightNumber}.`);
        },
      });
    } catch (error) {
      const { message } = toFriendlyError(error);
      toast.error(`We couldn’t change the flight. ${message}`);
      void results.mutate();
    }
  }

  const page = results.data && !isRoundTripResponse(results.data) ? results.data : undefined;
  const { allowed, otherFare } = page ? splitCandidates(page.items, segment) : { allowed: [], otherFare: 0 };

  return (
    <section className={`card ${styles.bookingCard}`} aria-labelledby="change-flight-title">
      <h2 id="change-flight-title">Change flight</h2>
      <p className="field-hint">
        Move this booking to another {segment.flight.departureAirport} → {segment.flight.arrivalAirport} flight of the same
        airline, in {CABIN_LABELS[segment.cabinClass].toLowerCase()}, at the same fare of{' '}
        {formatMoney(segment.farePerPassengerCents, booking.currency)} per passenger.
      </p>
      {!open ? (
        <button type="button" className="btn" onClick={() => setOpen(true)}>Change flight</button>
      ) : (
        <>
          <form className={styles.changeSearch} onSubmit={search}>
            <label className="field">
              <span className="field-label">New departure date</span>
              <input className="field-input" type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary">Find flights</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setSearchedDate(null); }}>Cancel</button>
          </form>
          {searchedDate === null ? null : results.error ? (
            <Alert variant="error" hint={toFriendlyError(results.error).hint} onRetry={() => void results.mutate()}>
              We couldn’t load the flights.
            </Alert>
          ) : !page ? (
            <p><Spinner size="sm" label="Loading flights" /> Loading flights…</p>
          ) : (
            <>
              {allowed.length === 0 ? (
                <p>No other flight of this airline on {searchedDate} can take this booking at the same fare. Try another date.</p>
              ) : (
                <ul className={styles.changeList} aria-label={`Flights you can change to on ${searchedDate}`}>
                  {allowed.map((flight) => (
                    <li key={flight.id} className={styles.changeOption}>
                      <span>
                        <strong>{flight.flightNumber}</strong>{' '}
                        {formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true })} →{' '}
                        {formatInZone(flight.arrivalAt, flight.arrivalTimeZone, { showZone: true })}
                      </span>
                      <button type="button" className="btn btn-sm" onClick={() => void move(flight)}
                        aria-label={`Change to ${flight.flightNumber}`}>
                        Change to this flight
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {otherFare > 0 ? (
                <p className="field-hint">
                  {otherFare === 1 ? '1 other flight' : `${otherFare} other flights`} of this airline that day {otherFare === 1 ? 'has' : 'have'} a
                  different fare or too few seats. Changing to a different fare is not offered online yet.
                </p>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}
