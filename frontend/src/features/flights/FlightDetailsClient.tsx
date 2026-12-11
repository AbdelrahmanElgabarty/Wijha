'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { flightDetailsKey, type FlightDetails } from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { isNotFoundError } from '@/lib/api';
import { describeTier } from '@/lib/cancellationTiers';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { loginUrl } from '@/lib/returnTo';
import { baggageText, isBookable, seatsText, type FlightDetailsCabin } from './flightDetails';
import { CABIN_LABELS, arrivalDayMark, formatDuration } from './searchParams';
import { DayMark } from './FlightResultCard';
import { buildBookingHref } from './selection';

export interface FlightDetailsClientProps {
  /** The flight in the address bar (`/flights/<id>`). */
  id: string;
  /** Carried from the search; the booking link needs it. Falls back to one traveller. */
  passengers?: number;
  /** Loaded on the server; when absent the client loads the same public endpoint. */
  initialFlight?: FlightDetails;
}

/**
 * FLT-17: one flight in full — airline, flight number, airports, airport-local times, duration, every
 * cabin with its fare, seats left and baggage allowance, and the airline's cancellation tiers. Each
 * cabin has a Book action that leads to the booking wizard; a guest is sent to sign in first and comes
 * back to the same booking link.
 */
export function FlightDetailsClient({ id, passengers = 1, initialFlight }: FlightDetailsClientProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightDetailsClient');
  const { user, loading: authLoading } = useAuth();
  const detail = useApi<FlightDetails>(
    flightDetailsKey(id),
    initialFlight ? { fallbackData: initialFlight, revalidateOnMount: false } : undefined,
  );
  const flight = detail.data;
  const friendly = detail.error ? toFriendlyError(detail.error) : null;
  const notFound = isNotFoundError(friendly);

  /**
   * FLT-17: a logged-in traveller goes straight to the wizard. While the session is still being checked
   * the wizard link is used (its own guard bounces a guest to login); once the answer is "guest", the
   * Book action signs in first and returns here, so nobody is sent to a protected page needlessly.
   */
  function bookHref(cabin: FlightDetailsCabin): string | null {
    if (!flight) return null;
    const target = buildBookingHref({ outboundId: flight.id, outboundCabin: cabin.cabinClass }, passengers);
    if (!target) return null;
    return !authLoading && !user ? loginUrl(target) : target;
  }

  return (
    <>
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('flights'), href: '/flights' },
          { label: flight ? `${flight.airline.name} ${flight.flightNumber}` : t('flightDetails') },
        ]}
      />
      <PageHeader
        title={flight ? `${flight.airline.name} ${flight.flightNumber}` : t('flightDetails')}
        description={
          flight
            ? t('iatacodeToIatacode2Departureat', { iataCode: flight.departureAirport.iataCode, iataCode2: flight.arrivalAirport.iataCode, departureAt: p(formatDuration(
                flight.departureAt,
                flight.arrivalAt,
              )) })
            : t('airlineRouteLocalTimesCabinsAnd')
        }
      />

      {!flight && detail.isLoading ? (
        <div className="flight-loading" aria-busy="true" aria-label={t('flightDetails')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!flight && notFound ? (
        <EmptyState
          title={t('flightNotFound')}
          description={t('thisFlightMayHaveBeenRemoved')}
          action={{ label: t('searchFlights'), href: '/flights' }}
        />
      ) : null}

      {!flight && friendly && !notFound ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadThisFlight')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void detail.mutate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {flight ? (
        <div className="flight-details">
          <Card title={t('flight')}>
            <div className="flight-details-heading">
              <p className="flight-route" aria-label={t('iatacodeToIatacode2', { iataCode: flight.departureAirport.iataCode, iataCode2: flight.arrivalAirport.iataCode })}>
                <span>{flight.departureAirport.iataCode}</span>
                <span className="direction-arrow" aria-hidden="true">&#8594;</span>
                <span>{flight.arrivalAirport.iataCode}</span>
              </p>
              <StatusBadge status={flight.status} />
            </div>

            <dl className="flight-times">
              <div>
                <dt>{t('departs')}</dt>
                <dd>
                  <time dateTime={flight.departureAt}>
                    {formatInZone(flight.departureAt, flight.departureAirport.timeZone, { showZone: true })}
                  </time>
                  <span className="flight-airport">
                    {flight.departureAirport.name} ({flight.departureAirport.iataCode})
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('arrives')}</dt>
                <dd>
                  <time dateTime={flight.arrivalAt}>
                    {formatInZone(flight.arrivalAt, flight.arrivalAirport.timeZone, { showZone: true })}
                  </time>
                  <DayMark
                    mark={p(arrivalDayMark(flight.departureAt, flight.departureAirport.timeZone, flight.arrivalAt, flight.arrivalAirport.timeZone))}
                  />
                  <span className="flight-airport">
                    {flight.arrivalAirport.name} ({flight.arrivalAirport.iataCode})
                  </span>
                </dd>
              </div>
              <div>
                <dt>{t('duration')}</dt>
                <dd>{p(formatDuration(flight.departureAt, flight.arrivalAt))}</dd>
              </div>
            </dl>

            {!isBookable(flight.status) ? (
              <p className="flight-step-hint">
                {t('thisFlightIsStatusAndCan', { status: flight.status.toLowerCase() })}
              </p>
            ) : null}
          </Card>

          <Card title={t('cabinsAndFares')}>
            {flight.cabins.length === 0 ? (
              <p className="field-hint">{t('thisFlightHasNoCabinsOn')}</p>
            ) : (
              <ul className="flight-cabin-list">
                {flight.cabins.map((cabin) => {
                  const href = bookHref(cabin);
                  return (
                    <li key={cabin.cabinClass} className="flight-cabin flight-details-cabin">
                      <span className="flight-cabin-name">{p(CABIN_LABELS[cabin.cabinClass])}</span>
                      <span className="flight-cabin-price">
                        {formatMoney(cabin.priceCents, flight.currency)}{' '}
                        <span className="field-hint">{t('perAdult')}</span>
                      </span>
                      <span className="flight-cabin-seats">{p(seatsText(cabin.availableSeats))}</span>
                      <span className="flight-details-baggage">
                        <span className="field-hint">{t('baggage')}</span> {p(baggageText(cabin.baggageAllowance))}
                      </span>
                      {passengers > 1 ? (
                        <span className="flight-cabin-total">
                          {t('amountForPassengersPassengersAtThe', { amount: formatMoney(cabin.priceCents * passengers, flight.currency), passengers })}
                        </span>
                      ) : null}
                      {isBookable(flight.status) && cabin.availableSeats > 0 && cabin.availableSeats < passengers ? (
                        <p className="flight-step-hint">
                          {t('onlyAvailableseatsForPassengersPassengers', { availableSeats: p(seatsText(cabin.availableSeats)).toLowerCase(), passengers })}
                        </p>
                      ) : null}
                      {href && isBookable(flight.status) && cabin.availableSeats >= passengers ? (
                        <Link
                          className="btn btn-primary flight-details-book"
                          href={href}
                          aria-label={t('bookCabinLabelsOnFlightnumber', { CABIN_LABELS: p(CABIN_LABELS[cabin.cabinClass]), flightNumber: flight.flightNumber })}
                        >
                          {t('book')}
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title={t('cancellationPolicy')}>
            {flight.cancellationPolicy.cancellationTiers.length === 0 ? (
              <p>{t('thisAirlineDoesNotRefundCancellations')}</p>
            ) : (
              <ul className="flight-policy-list">
                {flight.cancellationPolicy.cancellationTiers.map((tier) => (
                  <li key={tier.daysBeforeThreshold}>{p(describeTier(tier, 'departure'))}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : null}
    </>
  );
}
