import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { FlightCabinClass, FlightCabinOption, FlightSearchItem } from '@/api/flights';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { CABIN_LABELS, arrivalDayMark, formatDuration } from './searchParams';

export interface FlightResultCardProps {
  flight: FlightSearchItem;
  /** How many travellers need a seat; used for the cabin total. */
  passengers: number;
  /** FLT-12: the cabin already chosen on this flight, shown as selected. */
  selectedCabin?: FlightCabinClass;
  /** FLT-12: when given, each cabin gets a Select button that chooses this flight and cabin. */
  onSelectCabin?: (cabin: FlightCabinOption) => void;
  /** FLT-17: the public details page for this flight (with the party size), when it should be linked. */
  detailsHref?: string;
}

/**
 * FLT-11: one flight with its two airport-local times, its duration and the cabins that still have
 * enough seats. FLT-15: the price is the cabin fare formatted by the shared money helper.
 * FLT-12: a selectable card lets the traveller pick the outbound and then the return leg.
 * FLT-17: each card links to the flight's own page with the baggage and cancellation details.
 */
export function FlightResultCard({ flight, passengers, selectedCabin, onSelectCabin, detailsHref }: FlightResultCardProps) {
  const p = usePhrase();
  const t = useTranslations('flightResultCard');
  return (
    <article className="flight-card" aria-label={t('nameFlightFlightnumber', { name: flight.airline.name, flightNumber: flight.flightNumber })}>
      <header className="flight-card-header">
        <div>
          <p className="flight-airline">{flight.airline.name}</p>
          <p className="flight-number">{flight.flightNumber}</p>
        </div>
        <p className="flight-route" aria-label={t('departureairportToArrivalairport', { departureAirport: flight.departureAirport, arrivalAirport: flight.arrivalAirport })}>
          <span>{flight.departureAirport}</span>
          <span className="direction-arrow" aria-hidden="true">&#8594;</span>
          <span>{flight.arrivalAirport}</span>
        </p>
      </header>

      <dl className="flight-times">
        <div>
          <dt>{t('departs')}</dt>
          <dd>
            <time dateTime={flight.departureAt}>{formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true })}</time>
            <span className="flight-airport">{flight.departureAirport}</span>
          </dd>
        </div>
        <div>
          <dt>{t('arrives')}</dt>
          <dd>
            <time dateTime={flight.arrivalAt}>{formatInZone(flight.arrivalAt, flight.arrivalTimeZone, { showZone: true })}</time>
            <DayMark mark={p(arrivalDayMark(flight.departureAt, flight.departureTimeZone, flight.arrivalAt, flight.arrivalTimeZone))} />
            <span className="flight-airport">{flight.arrivalAirport}</span>
          </dd>
        </div>
        <div>
          <dt>{t('duration')}</dt>
          <dd>{p(formatDuration(flight.departureAt, flight.arrivalAt))}</dd>
        </div>
      </dl>

      <div className="flight-cabins">
        <p className="flight-cabins-legend">{t('cabinAndFare')}</p>
        {flight.cabins.length === 0 ? (
          <p className="field-hint">{t('noCabinHasEnoughSeatsFor')}</p>
        ) : (
          <ul className="flight-cabin-list">
            {flight.cabins.map((cabin) => (
              <CabinRow
                key={cabin.cabinClass}
                cabin={cabin}
                currency={flight.currency}
                passengers={passengers}
                flightNumber={flight.flightNumber}
                selected={cabin.cabinClass === selectedCabin}
                onSelect={onSelectCabin}
              />
            ))}
          </ul>
        )}
      </div>

      {detailsHref ? (
        <p className="flight-card-footer">
          <Link
            className="flight-details-link"
            href={detailsHref}
            aria-label={t('viewDetailsOfNameFlightFlightnumber', { name: flight.airline.name, flightNumber: flight.flightNumber })}
          >
            {t('viewFlightDetails')}
          </Link>
        </p>
      ) : null}
    </article>
  );
}

function CabinRow({
  cabin,
  currency,
  passengers,
  flightNumber,
  selected,
  onSelect,
}: {
  cabin: FlightCabinOption;
  currency: string;
  passengers: number;
  flightNumber: string;
  selected: boolean;
  onSelect?: (cabin: FlightCabinOption) => void;
}) {
  const p = usePhrase();
  const t = useTranslations('flightResultCard');
  return (
    <li className={`flight-cabin${selected ? ' flight-cabin-selected' : ''}`}>
      <span className="flight-cabin-name">{p(CABIN_LABELS[cabin.cabinClass])}</span>
      <span className="flight-cabin-price">
        {formatMoney(cabin.priceCents, currency)} <span className="field-hint">{t('perAdult')}</span>
      </span>
      <span className="flight-cabin-seats">{t('availableseatsSeatsLeft', { availableSeats: cabin.availableSeats })}</span>
      <span className="flight-cabin-total">
        {t('amountForPassengersPassengersAtThe', { amount: formatMoney(cabin.priceCents * passengers, currency), passengers })}
      </span>
      {onSelect ? (
        <button
          type="button"
          className="btn btn-sm flight-cabin-select"
          aria-pressed={selected}
          aria-label={t('cabinLabelsFareOnFlightnumber', { CABIN_LABELS: p(CABIN_LABELS[cabin.cabinClass]), flightNumber })}
          onClick={() => onSelect(cabin)}
        >
          {selected ? t('selected') : t('select')}
        </button>
      ) : null}
    </li>
  );
}

/** Final test: "+1 day" next to an arrival on a later local date. */
export function DayMark({ mark }: { mark: string }) {
  const t = useTranslations('flightResultCard');
  if (!mark) return null;
  return (
    <span className="flight-day-mark" title={t('arrivesMarkInLocalTime', { mark })}>
      {mark}
    </span>
  );
}
