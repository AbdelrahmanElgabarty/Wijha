'use client';

import { usePhrase } from '@/i18n/phrases';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import {
  flightBookingSeatMapKey,
  selectFlightBookingSeat,
  type FlightBookingDetails,
  type FlightBookingSeatMap,
  type FlightBookingSeatSelection as SeatSelectionResult,
} from '@/api/flightBookings';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Skeleton } from '@/components/Skeleton';
import styles from './flight-bookings.module.css';
import { cabinRows, LEFT_LETTERS, RIGHT_LETTERS, seatPosition } from './seatMapLayout';

type BookingSegment = FlightBookingDetails['segments'][number];
type BookingPassenger = FlightBookingDetails['passengers'][number];
type Seat = FlightBookingSeatMap['seats'][number];

interface SeatSelectionProps {
  id: string;
  segments: BookingSegment[];
  passengers: BookingPassenger[];
  seatSelections: NonNullable<FlightBookingDetails['seatSelections']>;
  onSelectionUpdated: (selections: SeatSelectionResult['seatSelections']) => void;
}

interface FlightSeatMapProps {
  id: string;
  segment: BookingSegment;
  segmentIndex: number;
  passengers: BookingPassenger[];
  seatSelections: SeatSelectionProps['seatSelections'];
  onSelectionUpdated: SeatSelectionProps['onSelectionUpdated'];
}

function FlightSeatMap({
  id,
  segment,
  segmentIndex,
  passengers,
  seatSelections,
  onSelectionUpdated,
}: FlightSeatMapProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightBookingSeatSelection');
  const [selectedPassengerIndex, setSelectedPassengerIndex] = useState(() => (
    passengers.findIndex((passenger) => passenger.passengerType !== 'INFANT')
  ));
  const [isSaving, setIsSaving] = useState(false);
  const [selectionError, setSelectionError] = useState<ReturnType<typeof toFriendlyError> | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [currentSelections, setCurrentSelections] = useState(seatSelections);
  const seatMap = useApi<FlightBookingSeatMap>(
    flightBookingSeatMapKey(id, { flightId: segment.flightId }),
  );
  const selectedPassenger = passengers[selectedPassengerIndex];
  const assignedSeat = currentSelections.find(
    (selection) =>
      selection.flightId === segment.flightId &&
      selection.passengerIndex === selectedPassengerIndex,
  )?.seat;

  async function chooseSeat(seat: string) {
    if (!selectedPassenger || isSaving) return;
    setIsSaving(true);
    setSelectionError(null);
    setSuccessMessage(null);
    try {
      const result = await selectFlightBookingSeat(id, {
        seat,
        passengerIndex: selectedPassengerIndex,
        flightId: segment.flightId,
      });
      setCurrentSelections(result.seatSelections);
      onSelectionUpdated(result.seatSelections);
      if (seatMap.data) {
        const updatedSeats = seatMap.data.seats.map((entry) => {
          if (entry.seat === seat) return { ...entry, status: 'YOURS' as const };
          if (entry.seat === assignedSeat) return { ...entry, status: 'FREE' as const };
          return entry;
        });
        void seatMap.mutate({ ...seatMap.data, seats: updatedSeats }, { revalidate: false });
      }
      setSuccessMessage(t('seatSelectedForFullname', { seat, fullName: selectedPassenger.fullName }));
    } catch (error) {
      setSelectionError(toFriendlyError(error));
    } finally {
      setIsSaving(false);
    }
  }

  function seatLabel(seat: Seat): string {
    const position = seatPosition(seat.seat);
    const name = t('seatSeatValue', { seat: seat.seat, value: position ? `, ${position}` : '' });
    if (seat.status === 'TAKEN') return t('nameTaken', { name });
    if (seat.status === 'YOURS') {
      return seat.seat === assignedSeat
        ? t('nameSelectedForFullname', { name, fullName: selectedPassenger?.fullName ?? t('aPassenger') })
        : t('nameAssignedToAnotherPassengerOn', { name });
    }
    return t('nameFreeValue', { name, value: selectedPassenger ? t('chooseForFullname', { fullName: selectedPassenger.fullName }) : '' });
  }

  function seatButton(seat: Seat | null, letter: string) {
    if (!seat) return <span key={letter} className={styles.seatGap} aria-hidden="true" />;
    return (
      <button
        className={`${styles.seat} ${
          seat.status === 'FREE' ? styles.seatFree : seat.status === 'TAKEN' ? styles.seatTaken : styles.seatYours
        }`}
        type="button"
        key={seat.seat}
        aria-label={seatLabel(seat)}
        aria-pressed={seat.seat === assignedSeat}
        disabled={isSeatDisabled(seat)}
        onClick={() => void chooseSeat(seat.seat)}
      >
        {letter}
      </button>
    );
  }

  function isSeatDisabled(seat: Seat): boolean {
    return isSaving || seat.status !== 'FREE' || !selectedPassenger;
  }

  return (
    <section className={styles.seatFlight} aria-labelledby={`seat-flight-${segmentIndex}`}>
      <div className={styles.seatFlightHeader}>
        <h3 id={`seat-flight-${segmentIndex}`}>
          {segmentIndex === 0 ? t('outbound') : segmentIndex === 1 ? t('return') : t('flightSegmentindex', { segmentIndex: segmentIndex + 1 })}
        </h3>
        <span>{segment.flight.flightNumber}</span>
      </div>

      <label className="field">
        <span>{t('chooseAPassenger')}</span>
        <select
          value={selectedPassengerIndex < 0 ? '' : selectedPassengerIndex}
          onChange={(event) => {
            setSelectedPassengerIndex(Number(event.currentTarget.value));
            setSelectionError(null);
            setSuccessMessage(null);
          }}
          disabled={passengers.every((passenger) => passenger.passengerType === 'INFANT')}
        >
          {passengers.map((passenger, passengerIndex) => (
            <option
              key={`${passenger.fullName}:${passengerIndex}`}
              value={passengerIndex}
              disabled={passenger.passengerType === 'INFANT'}
            >
              {passenger.fullName} ({p(passenger.passengerType.toLowerCase())})
            </option>
          ))}
        </select>
      </label>

      {seatMap.isLoading ? (
        <div aria-busy="true" aria-label={t('seatMap')}>
          <Skeleton lines={4} />
        </div>
      ) : null}

      {seatMap.error ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadTheSeatMap')}
          hint={toFriendlyError(seatMap.error).hint}
          onRetry={() => void seatMap.mutate()}
          retryLabel={t('refreshSeatMap')}
        >
          {toFriendlyError(seatMap.error).message}
        </Alert>
      ) : null}

      {selectionError ? (
        <Alert
          variant="error"
          title={t('weCouldntSelectThatSeat')}
          hint={selectionError.hint}
          onRetry={() => {
            setSelectionError(null);
            void seatMap.mutate();
          }}
          retryLabel={t('refreshSeatMap')}
        >
          {selectionError.message}
        </Alert>
      ) : null}

      {successMessage ? <p className={styles.seatSuccess} role="status">{successMessage}</p> : null}

      {seatMap.data ? (
        <>
          {seatMap.data.seats.length === 0 ? (
            <p className={styles.muted}>{t('noSeatsAreAvailableInThis')}</p>
          ) : (
            <>
              <ul className={styles.seatLegend} aria-label={t('seatAvailability')}>
                <li><span className={`${styles.seatLegendSwatch} ${styles.seatFree}`} />{t('free')}</li>
                <li><span className={`${styles.seatLegendSwatch} ${styles.seatTaken}`} />{t('taken')}</li>
                <li><span className={`${styles.seatLegendSwatch} ${styles.seatYours}`} />{t('onYourBooking')}</li>
              </ul>
              <div className={styles.cabin} role="group" aria-label={t('flightnumberSeatMap', { flightNumber: segment.flight.flightNumber })}>
                <p className={styles.cabinFront}>{t('frontOfThePlane')}</p>
                <div className={styles.cabinHeader} aria-hidden="true">
                  <span />
                  {LEFT_LETTERS.map((letter) => <span key={letter}>{letter}</span>)}
                  <span />
                  {RIGHT_LETTERS.map((letter) => <span key={letter}>{letter}</span>)}
                  <span />
                </div>
                {cabinRows(seatMap.data.seats).map((row) => (
                  <div key={row.row} className={styles.cabinRow} role="group" aria-label={t('rowRow', { row: row.row })}>
                    <span className={styles.cabinRowNumber} aria-hidden="true">{row.row}</span>
                    {row.left.map((seat, index) => seatButton(seat, LEFT_LETTERS[index]))}
                    <span className={styles.cabinAisle} aria-hidden="true" />
                    {row.right.map((seat, index) => seatButton(seat, RIGHT_LETTERS[index]))}
                    <span className={styles.cabinRowNumber} aria-hidden="true">{row.row}</span>
                  </div>
                ))}
                <p className={styles.cabinHint}>{t('aAndFAreWindowSeats')}</p>
              </div>
            </>
          )}
        </>
      ) : null}
    </section>
  );
}

export function FlightBookingSeatSelection({
  id,
  segments,
  passengers,
  seatSelections,
  onSelectionUpdated,
}: SeatSelectionProps) {
  const t = useTranslations('flightBookingSeatSelection');
  const selectablePassengers = passengers.filter((passenger) => passenger.passengerType !== 'INFANT');

  return (
    <section className={`card ${styles.bookingCard}`} aria-labelledby="seat-selection-title">
      <h2 id="seat-selection-title">{t('chooseYourSeats')}</h2>
      {passengers.length === 0 ? (
        <p className={styles.muted}>{t('seatSelectionIsUnavailableBecausePassenger')}</p>
      ) : selectablePassengers.length === 0 ? (
        <p className={styles.muted}>{t('infantsDoNotOccupySeatsSo')}</p>
      ) : segments.length === 0 ? (
        <p className={styles.muted}>{t('flightDetailsAreUnavailableSoSeats')}</p>
      ) : (
        <div className={styles.seatFlights}>
          {segments.map((segment, segmentIndex) => (
            <FlightSeatMap
              key={segment.flightId}
              id={id}
              segment={segment}
              segmentIndex={segmentIndex}
              passengers={passengers}
              seatSelections={seatSelections}
              onSelectionUpdated={onSelectionUpdated}
            />
          ))}
        </div>
      )}
    </section>
  );
}
