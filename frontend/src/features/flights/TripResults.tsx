'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  flightDetailsKey,
  type FlightCabinClass,
  type FlightCabinOption,
  type FlightDetails,
  type FlightSearchItem,
  type FlightSearchPage,
} from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { emptyMessages } from '@/components/emptyMessages';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { FlightResultCard } from './FlightResultCard';
import {
  buildBookingHref,
  cabinOf,
  departsAfter,
  summaryFromDetails,
  summaryFromSearchItem,
  tripTotalCents,
  type FlightSummary,
  type FlightSummaryCabin,
} from './selection';
import { CABIN_LABELS, isSelectionComplete, type FlightSelection } from './searchParams';

/**
 * FLT-12 / ITN-26, live-test row 10: the one round-trip flow. The main flight search and the itinerary Flights tab
 * both show their results through this, so a round trip is always picked the same way (outbound first, then a
 * return that leaves after it lands) and booked as ONE booking with two segments on the same /book page.
 */

/** The searched route and dates, for the section headings. */
export interface TripRoute {
  departureAirport: string;
  arrivalAirport: string;
  departureDate: string;
  returnDate?: string;
}

/** Something to show under each result card, for example the itinerary's Save button. */
export type CardExtra = (flight: FlightSearchItem) => ReactNode;

/** Picks the outbound and return of a round trip and offers the booking. Works out the chosen legs itself. */
export function RoundTripPicker({
  route,
  passengers,
  outbound,
  inbound,
  selection,
  onSelectionChange,
  cardExtra,
}: {
  route: TripRoute;
  passengers: number;
  outbound: FlightSearchPage;
  inbound: FlightSearchPage;
  selection: FlightSelection;
  onSelectionChange: (selection: FlightSelection) => void;
  cardExtra?: CardExtra;
}) {
  const outboundOnPage = outbound.items.find((flight) => flight.id === selection.outboundId);
  const outboundLeg = useChosenLeg(selection.outboundId, outboundOnPage);
  const returnOnPage = inbound.items.find((flight) => flight.id === selection.returnId);
  const returnLeg = useChosenLeg(selection.returnId, returnOnPage);

  const outboundCabin = cabinOf(outboundLeg.summary, selection.outboundCabin);
  const returnCabin = cabinOf(returnLeg.summary, selection.returnCabin);

  /** Return search starts from the chosen outbound: no option may leave before it lands. */
  const returnPage = {
    ...inbound,
    items: inbound.items.filter(
      (flight) => !outboundLeg.summary || departsAfter(outboundLeg.summary.arrivalAt, flight.departureAt),
    ),
  };
  const hiddenReturns = inbound.items.length - returnPage.items.length;
  const bookingHref = isSelectionComplete(selection, true) ? buildBookingHref(selection, passengers) : null;

  return (
    <RoundTripSelection
      query={{ ...route, passengers }}
      outbound={outbound}
      inbound={inbound}
      selection={selection}
      outboundLeg={outboundLeg}
      outboundCabin={outboundCabin}
      returnPage={returnPage}
      hiddenReturns={hiddenReturns}
      returnLeg={returnLeg}
      returnCabin={returnCabin}
      bookingHref={bookingHref}
      onSelectionChange={onSelectionChange}
      cardExtra={cardExtra}
    />
  );
}

/**
 * FLT-12: step 1 picks the outbound, step 2 offers only returns that leave after it lands, and once
 * both are chosen the trip summary shows the two legs and the total before continuing to booking.
 */
function RoundTripSelection({
  query,
  outbound,
  inbound,
  selection,
  outboundLeg,
  outboundCabin,
  returnPage,
  hiddenReturns,
  returnLeg,
  returnCabin,
  bookingHref,
  onSelectionChange,
  cardExtra,
}: {
  query: TripRoute & { passengers: number };
  outbound: FlightSearchPage;
  inbound: FlightSearchPage;
  selection: FlightSelection;
  outboundLeg: ChosenLeg;
  outboundCabin: FlightSummaryCabin | null;
  returnPage: FlightSearchPage;
  hiddenReturns: number;
  returnLeg: ChosenLeg;
  returnCabin: FlightSummaryCabin | null;
  bookingHref: string | null;
  onSelectionChange: (selection: FlightSelection) => void;
  cardExtra?: CardExtra;
}) {
  const t = useTranslations('tripResults');
  const clearReturn = { outboundId: selection.outboundId, outboundCabin: selection.outboundCabin };

  if (!selection.outboundId) {
    return (
      <>
        <FlightSection
          title={t('step1OutboundFlights')}
          description={t('departureairportToArrivalairportOnDate', { departureAirport: query.departureAirport, arrivalAirport: query.arrivalAirport, date: formatTripDate(query.departureDate) })}
          page={outbound}
          passengers={query.passengers}
          onSelectCabin={(flight, cabin) => onSelectionChange({ outboundId: flight.id, outboundCabin: cabin.cabinClass })}
          cardExtra={cardExtra}
        />
        {outbound.items.length > 0 ? (
          <p className="flight-step-hint">
            {t('chooseYourOutboundFlightFirstReturn')}
          </p>
        ) : null}
      </>
    );
  }

  if (outboundLeg.error) {
    return <FlightLegError title={t('couldNotLoadYourOutboundFlight')} error={outboundLeg.error} onRetry={outboundLeg.retry} />;
  }
  if (outboundLeg.isLoading || !outboundLeg.summary) return <FlightLegLoading label={t('loadingYourOutboundFlight')} />;
  if (!outboundCabin) {
    return <LegUnavailable onChooseAgain={() => onSelectionChange({})} />;
  }

  return (
    <>
      <section className="flight-selection" aria-label={t('yourOutboundFlight')}>
        <SelectionRow
          label={t('yourOutbound')}
          flight={outboundLeg.summary}
          cabin={outboundCabin}
          passengers={query.passengers}
          changeLabel={t('changeFlight')}
          onChange={() => onSelectionChange({})}
        />
      </section>

      <FlightSection
        title={t('step2ReturnFlights')}
        description={t('arrivalairportToDepartureairportOnDate', { arrivalAirport: outboundLeg.summary.arrivalAirport, departureAirport: outboundLeg.summary.departureAirport, date: formatTripDate(
          query.returnDate ?? '',
        ) })}
        note={
          hiddenReturns > 0
            ? t('hiddenreturnsHiddenreturnsBeforeYourOutboundLands', { hiddenReturns })
            : undefined
        }
        page={returnPage}
        passengers={query.passengers}
        selectedId={selection.returnId}
        selectedCabin={selection.returnCabin}
        onSelectCabin={(flight, cabin) =>
          onSelectionChange({ ...clearReturn, returnId: flight.id, returnCabin: cabin.cabinClass })
        }
        cardExtra={cardExtra}
      />

      {selection.returnId ? (
        returnLeg.error ? (
          <FlightLegError title={t('couldNotLoadYourReturnFlight')} error={returnLeg.error} onRetry={returnLeg.retry} />
        ) : returnLeg.isLoading || !returnLeg.summary ? (
          <FlightLegLoading label={t('loadingYourReturnFlight')} />
        ) : !returnCabin ? (
          <LegUnavailable onChooseAgain={() => onSelectionChange(clearReturn)} />
        ) : (
          <TripSummary
            outbound={outboundLeg.summary}
            outboundCabin={outboundCabin}
            inbound={returnLeg.summary}
            inboundCabin={returnCabin}
            passengers={query.passengers}
            bookingHref={bookingHref}
            onChangeOutbound={() => onSelectionChange({})}
            onChangeReturn={() => onSelectionChange(clearReturn)}
          />
        )
      ) : inbound.items.length === 0 ? null : (
        <p className="flight-step-hint">{t('nowChooseYourReturnFlightTo')}</p>
      )}
    </>
  );
}

interface ChosenLeg {
  summary: FlightSummary | null;
  isLoading: boolean;
  error: unknown;
  retry: () => void;
}

/**
 * The chosen leg from the current page when it is there (the usual case), otherwise from the public
 * flight details, so the summary survives paging, filtering, a reload and the Back button.
 */
function useChosenLeg(id: string | undefined, known: FlightSearchItem | undefined): ChosenLeg {
  const key = id && !known ? flightDetailsKey(id) : null;
  const { data, error, isLoading, mutate } = useApi<FlightDetails>(key);
  const summary = known ? summaryFromSearchItem(known) : data ? summaryFromDetails(data) : null;
  return { summary, isLoading: Boolean(key) && isLoading, error, retry: () => void mutate() };
}

export function FlightSection({
  title,
  description,
  note,
  page,
  passengers,
  selectedId,
  selectedCabin,
  onSelectCabin,
  cardExtra,
}: {
  title: string;
  description?: string;
  note?: string;
  page: FlightSearchPage;
  passengers: number;
  selectedId?: string;
  selectedCabin?: FlightCabinClass;
  onSelectCabin?: (flight: FlightSearchItem, cabin: FlightCabinOption) => void;
  cardExtra?: CardExtra;
}) {
  return (
    <div className="flight-section">
      <div className="flight-section-header">
        <h3 className="flight-section-title">{title}</h3>
        {description ? <p className="flight-section-description">{description}</p> : null}
        {note ? <p className="flight-section-description">{note}</p> : null}
      </div>
      {page.items.length === 0 ? (
        <EmptyState {...emptyMessages.flightSearch} headingLevel={4} />
      ) : (
        <ul className="flight-list">
          {page.items.map((flight) => (
            <li key={flight.id}>
              <FlightResultCard
                flight={flight}
                passengers={passengers}
                detailsHref={`/flights/${encodeURIComponent(flight.id)}?passengers=${passengers}`}
                selectedCabin={flight.id === selectedId ? selectedCabin : undefined}
                onSelectCabin={onSelectCabin ? (cabin) => onSelectCabin(flight, cabin) : undefined}
              />
              {cardExtra?.(flight)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One chosen leg: flight, local times, cabin and what it costs for the party. */
function SelectionRow({
  label,
  flight,
  cabin,
  passengers,
  changeLabel,
  onChange,
}: {
  label: string;
  flight: FlightSummary;
  cabin: FlightSummaryCabin;
  passengers: number;
  changeLabel: string;
  onChange: () => void;
}) {
  const p = usePhrase();
  const t = useTranslations('tripResults');
  return (
    <div className="flight-selection-row">
      <div className="flight-selection-row-header">
        <p className="flight-selection-label">
          {label}: {flight.airlineName} {flight.flightNumber}
        </p>
        <button type="button" className="btn btn-sm" onClick={onChange}>
          {changeLabel}
        </button>
      </div>
      <p className="flight-selection-route">
        {flight.departureAirport} <span className="direction-arrow" aria-hidden="true">&#8594;</span> {flight.arrivalAirport} ·{' '}
        {p(CABIN_LABELS[cabin.cabinClass])}
      </p>
      <p className="flight-selection-times">
        {formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true })} <span className="direction-arrow" aria-hidden="true">&#8594;</span>{' '}
        {formatInZone(flight.arrivalAt, flight.arrivalTimeZone, { showZone: true })}
      </p>
      <p className="flight-selection-fare">
        <strong>{formatMoney(cabin.priceCents, flight.currency)}</strong> {t('perAdultAmountForPassengersPassengers', { amount: formatMoney(cabin.priceCents * passengers, flight.currency), passengers })}
      </p>
    </div>
  );
}

/** FLT-12: both chosen legs and the total, shown before the traveller continues to the booking page. */
function TripSummary({
  outbound,
  outboundCabin,
  inbound,
  inboundCabin,
  passengers,
  bookingHref,
  onChangeOutbound,
  onChangeReturn,
}: {
  outbound: FlightSummary;
  outboundCabin: FlightSummaryCabin;
  inbound: FlightSummary;
  inboundCabin: FlightSummaryCabin;
  passengers: number;
  bookingHref: string | null;
  onChangeOutbound: () => void;
  onChangeReturn: () => void;
}) {
  const t = useTranslations('tripResults');
  const total = tripTotalCents(outboundCabin.priceCents, inboundCabin.priceCents, passengers);
  return (
    <section className="flight-selection" aria-labelledby="flight-trip-heading">
      <h3 id="flight-trip-heading" className="flight-selection-title">
        {t('yourTrip')}
      </h3>
      <SelectionRow
        label={t('outbound')}
        flight={outbound}
        cabin={outboundCabin}
        passengers={passengers}
        changeLabel={t('changeOutbound')}
        onChange={onChangeOutbound}
      />
      <SelectionRow
        label={t('return')}
        flight={inbound}
        cabin={inboundCabin}
        passengers={passengers}
        changeLabel={t('changeReturn')}
        onChange={onChangeReturn}
      />
      <p className="flight-selection-total" role="status">
        <span>
          {t('totalForPassengersPassengers', { passengers })}
        </span>
        <span>{formatMoney(total, outbound.currency)}</span>
      </p>
      <p className="field-hint">
        {t('faresArePerAdultChildren2')}
      </p>
      {bookingHref ? (
        <p className="flight-selection-actions">
          <Link className="btn btn-primary" href={bookingHref}>
            {t('continueToBooking')}
          </Link>
        </p>
      ) : null}
    </section>
  );
}

function LegUnavailable({ onChooseAgain }: { onChooseAgain: () => void }) {
  const t = useTranslations('tripResults');
  return (
    <>
      <Alert variant="warning" title={t('thisFareIsNoLongerAvailable')} hint={t('chooseAnotherFlightToContinue')}>
        <p>{t('theCabinYouPickedIsNo')}</p>
      </Alert>
      <p>
        <button type="button" className="btn" onClick={onChooseAgain}>
          {t('chooseAnotherFlight')}
        </button>
      </p>
    </>
  );
}

function FlightLegLoading({ label }: { label: string }) {
  return (
    <div className="flight-selection" aria-busy="true">
      <Spinner label={label} />
      <Skeleton lines={2} />
    </div>
  );
}

export function FlightLegError({ title, error, onRetry }: { title: string; error: unknown; onRetry: () => void }) {
  const toFriendlyError = useFriendlyError();
  const { message, hint } = toFriendlyError(error);
  return (
    <Alert variant="error" title={title} hint={hint} onRetry={onRetry}>
      {message}
    </Alert>
  );
}


/** A calendar date from the URL, shown without a time-zone shift (it is the same date everywhere). */
export function formatTripDate(text: string): string {
  if (!text) return '';
  return formatInZone(`${text}T00:00:00Z`, 'UTC', { dateOnly: true });
}
