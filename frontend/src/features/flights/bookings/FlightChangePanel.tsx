'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { activeFormatLocale } from '@/i18n/activeLocale';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import {
  changeFlightBooking,
  getFlightBooking,
  previewFlightChange,
  type FlightBookingChange,
  type FlightBookingDetails,
} from '@/api/flightBookings';
import { flightSearchKey, isRoundTripResponse, type FlightSearchItem, type FlightSearchResponse } from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { CABIN_LABELS } from '../searchParams';
import { FlightChangePayment } from './FlightChangePayment';
import styles from './flight-bookings.module.css';

type Segment = FlightBookingDetails['segments'][number];

/** The local calendar date of a local ISO time such as 2027-01-10T14:30:00+02:00. */
const localDate = (local: string) => local.slice(0, 10);

/** "2027-01-12" as "Tue, 12 Jan 2027": a calendar date, so it is read in UTC and never shifts a day. */
function formatSearchedDate(day: string): string {
  return new Intl.DateTimeFormat(activeFormatLocale('en-GB'), { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(`${day}T00:00:00Z`));
}

/** FLT-27 allows another flight of the same airline with this cabin and seats for everyone, at any fare. */
export function splitCandidates(items: FlightSearchItem[], segment: Segment) {
  const sameAirline = items.filter((item) => item.airline.id === segment.flight.airlineId && item.id !== segment.flightId);
  const cabinOf = (item: FlightSearchItem) => item.cabins.find((cabin) => cabin.cabinClass === segment.cabinClass);
  const allowed = sameAirline.filter((item) => {
    const cabin = cabinOf(item);
    return cabin !== undefined && cabin.availableSeats >= segment.seats;
  });
  return { allowed, unavailable: sameAirline.length - allowed.length };
}

/** The confirm-dialog text for a previewed change: same fare, pay the difference, or get it back. */
export function describeChange(flightNumber: string, when: string, differenceCents: number, currency: string): string {
  const seatsNote = 'Seats chosen on the current flight are released, so choose them again afterwards.';
  if (differenceCents > 0) {
    return `${flightNumber} on ${when} costs ${formatMoney(differenceCents, currency)} more in total. You pay only the difference by card next; your booking stays on its current flight until the payment is confirmed. ${seatsNote}`;
  }
  if (differenceCents < 0) {
    return `${flightNumber} on ${when} costs ${formatMoney(-differenceCents, currency)} less in total. Your booking moves now and the difference is refunded to the card you paid with. ${seatsNote}`;
  }
  return `Your booking moves to ${flightNumber} on ${when}, at the same fare. The passengers, reference and payment stay the same. ${seatsNote}`;
}

interface PaymentStep {
  clientSecret: string;
  amountCents: number;
  currency: string;
  expiresAt: string;
  flightNumber?: string;
}

const POLL_TRIES = 10;
const POLL_DELAY_MS = 2000;

/**
 * FLT-27 (row 30): move a confirmed one-way booking to another flight of the same airline on the same route and
 * cabin. The backend previews the new total first; a higher fare is paid by card for the difference only, a lower fare
 * is refunded. Shown only while the booked flight has not departed. The backend checks every rule again; its answer
 * (for example a fare that changed meanwhile) is shown as it comes.
 */
export function FlightChangePanel({ id, booking, onChanged, now: nowProp }: {
  id: string;
  booking: FlightBookingDetails;
  onChanged: (updated: FlightBookingDetails) => void;
  now?: number;
}) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightChangePanel');
  const segment = booking.segments.length === 1 ? booking.segments[0] : undefined;
  // Read once when the panel first shows (a clock read during render is not allowed).
  const [now] = useState(() => nowProp ?? Date.now());
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(segment ? localDate(segment.flight.departureLocal) : '');
  const [searchedDate, setSearchedDate] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentStep | null>(null);
  const [waitingForBank, setWaitingForBank] = useState(false);
  const [resuming, setResuming] = useState(false);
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

  /**
   * Final test C12: the list used to stay on the previously searched date until "Find flights" was pressed again,
   * so changing the date seemed to show the same flight. Once a search has run, a new valid date searches at once.
   */
  function pickDate(value: string) {
    setDate(value);
    if (searchedDate !== null && /^\d{4}-\d{2}-\d{2}$/.test(value)) setSearchedDate(value);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) setSearchedDate(date);
  }

  function finished(result: FlightBookingChange, flightNumber?: string) {
    onChanged(result.booking);
    if (result.outcome === 'PAYMENT_REQUIRED' && result.payment) {
      setPayment({ ...result.payment, flightNumber });
      return;
    }
    setOpen(false);
    setSearchedDate(null);
    const to = flightNumber ?? result.booking.flight.flightNumber;
    toast.success(
      result.refund
        ? t('yourBookingIsNowOnTo', { to, amount: formatMoney(result.refund.amountCents, result.refund.currency) })
        : t('yourBookingIsNowOnTo2', { to }),
    );
  }

  async function move(flight: FlightSearchItem) {
    const when = formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true });
    try {
      const preview = await previewFlightChange(id, flight.id);
      await confirm({
        title: t('moveToFlightnumber', { flightNumber: flight.flightNumber }),
        message: describeChange(flight.flightNumber, when, preview.differenceCents, preview.currency),
        confirmLabel: preview.differenceCents > 0 ? t('continueToPayment') : t('changeFlight'),
        onConfirm: async () => {
          finished(await changeFlightBooking(id, flight.id, preview.differenceCents), flight.flightNumber);
        },
      });
    } catch (error) {
      const { message } = toFriendlyError(error);
      toast.error(t('weCouldntChangeTheFlightMessage', { message }));
      void results.mutate();
    }
  }

  /** A change still waiting (a reloaded page, or a refund that failed): ask again for the same flight to pick it up. */
  async function resume() {
    const pending = booking.pendingChange;
    if (!pending) return;
    setResuming(true);
    try {
      finished(await changeFlightBooking(id, pending.replacementFlightId, pending.differenceCents));
    } catch (error) {
      const { message } = toFriendlyError(error);
      toast.error(t('weCouldntContinueTheChangeMessage', { message }));
    } finally {
      setResuming(false);
    }
  }

  /** Stripe took the payment; the backend moves the booking when Stripe's webhook arrives, usually within seconds. */
  async function paid() {
    const flightNumber = payment?.flightNumber;
    setPayment(null);
    setWaitingForBank(true);
    try {
      for (let attempt = 0; attempt < POLL_TRIES; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, POLL_DELAY_MS));
        const latest = await getFlightBooking(id).catch(() => null);
        if (latest && !latest.pendingChange) {
          onChanged(latest);
          setOpen(false);
          setSearchedDate(null);
          toast.success(t('paymentReceivedYourBookingIsNow', { flightNumber: flightNumber ?? latest.flight.flightNumber }));
          return;
        }
      }
      toast.success(t('paymentReceivedYourBookingMovesTo'));
    } finally {
      setWaitingForBank(false);
    }
  }

  if (payment) {
    return (
      <section className={`card ${styles.bookingCard}`} aria-labelledby="change-flight-title">
        <h2 id="change-flight-title">{t('payTheFareDifference')}</h2>
        <FlightChangePayment {...payment} onPaid={() => void paid()} onClose={() => setPayment(null)} />
      </section>
    );
  }

  const pending = booking.pendingChange;
  const page = results.data && !isRoundTripResponse(results.data) ? results.data : undefined;
  const { allowed, unavailable } = page ? splitCandidates(page.items, segment) : { allowed: [], unavailable: 0 };

  return (
    <section className={`card ${styles.bookingCard}`} aria-labelledby="change-flight-title">
      <h2 id="change-flight-title">{t('changeFlight')}</h2>
      <p className="field-hint">
        {t('moveThisBookingToAnotherDepartureairport', { departureAirport: segment.flight.departureAirport, arrivalAirport: segment.flight.arrivalAirport, CABIN_LABELS: CABIN_LABELS[segment.cabinClass].toLowerCase() })}
      </p>
      {waitingForBank ? (
        <p role="status"><Spinner size="sm" label={t('waitingForThePayment')} /> {t('paymentSentMovingYourBooking')}</p>
      ) : null}
      {pending && !waitingForBank ? (
        <Alert variant="info" hint={pending.differenceCents > 0
          ? t('nothingHasBeenChargedYetIf')
          : t('yourBookingHasNotMovedYet')}>
          {t('aChangeToAnotherFlightIs', { value: pending.differenceCents > 0
            ? t('amountToPay', { amount: formatMoney(pending.differenceCents, booking.currency) })
            : t('amountToRefund', { amount: formatMoney(-pending.differenceCents, booking.currency) }) })}{' '}
          <button type="button" className="btn btn-sm" disabled={resuming} onClick={() => void resume()}>
            {pending.differenceCents > 0 ? t('payNow') : t('finishTheChange')}
          </button>
        </Alert>
      ) : null}
      {!open ? (
        <button type="button" className="btn" onClick={() => setOpen(true)}>{t('changeFlight')}</button>
      ) : (
        <>
          <form className={styles.changeSearch} onSubmit={search}>
            <label className="field">
              <span className="field-label">{t('newDepartureDate')}</span>
              <input className="field-input" type="date" required value={date} onChange={(event) => pickDate(event.target.value)} />
            </label>
            <button type="submit" className="btn btn-primary">{t('findFlights')}</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setSearchedDate(null); }}>{t('cancel')}</button>
          </form>
          {searchedDate === null ? null : results.error ? (
            <Alert variant="error" hint={toFriendlyError(results.error).hint} onRetry={() => void results.mutate()}>
              {t('weCouldntLoadTheFlights')}
            </Alert>
          ) : !page ? (
            <p><Spinner size="sm" label={t('loadingFlights2')} /> {t('loadingFlights')}</p>
          ) : (
            <>
              {allowed.length === 0 ? (
                <p>{t('noOtherFlightOfThisAirline', { date: formatSearchedDate(searchedDate) })}</p>
              ) : (
                <>
                <p><strong>{t('flightsOnDate', { date: formatSearchedDate(searchedDate) })}</strong></p>
                <ul className={styles.changeList} aria-label={t('flightsYouCanChangeToOn', { searchedDate })}>
                  {allowed.map((flight) => (
                    <li key={flight.id} className={styles.changeOption}>
                      <span>
                        <strong>{flight.flightNumber}</strong>{' '}
                        {formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true })} →{' '}
                        {formatInZone(flight.arrivalAt, flight.arrivalTimeZone, { showZone: true })}
                        {' · '}
                        <FareHint flight={flight} segment={segment} currency={booking.currency} />
                      </span>
                      <button type="button" className="btn btn-sm" onClick={() => void move(flight)}
                        aria-label={t('changeToFlightnumber', { flightNumber: flight.flightNumber })}>
                        {t('changeToThisFlight')}
                      </button>
                    </li>
                  ))}
                </ul>
                </>
              )}
              {unavailable > 0 ? (
                <p className="field-hint">
                  {t('unavailableOfThisAirlineThatDay', { unavailable })}
                </p>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}

/** The cabin fare per adult on the other flight, against the booked one. The exact total comes from the preview. */
function FareHint({ flight, segment, currency }: { flight: FlightSearchItem; segment: Segment; currency: string }) {
  const t = useTranslations('flightChangePanel');
  const fare = flight.cabins.find((cabin) => cabin.cabinClass === segment.cabinClass)?.priceCents;
  if (fare === undefined) return null;
  const delta = fare - segment.farePerPassengerCents;
  if (delta === 0) return <>{t('sameFare')}</>;
  return <>{t('amountPerAdultValueAmount2', { amount: formatMoney(fare, currency), value: delta > 0 ? '+' : '−', amount2: formatMoney(Math.abs(delta), currency) })}</>;
}
