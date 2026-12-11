'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { formatInZone } from '@/lib/formatInZone';
import { myFlightsKey, type MyFlight, type MyFlightsPage } from '../api';
import { useOwnAirline } from '../useOwnAirline';
import { NewFlightAction } from './AirlineDeactivated';
import styles from '../airline.module.css';

const PAGE_SIZE = 10;

export function myFlightsHref(page: number): string {
  return page > 1 ? `/airline/flights?page=${page}` : '/airline/flights';
}

export function MyFlightsList({ page, initialData }: { page: number; initialData?: MyFlightsPage }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('myFlightsList');
  const router = useRouter();
  const { deactivated } = useOwnAirline();
  const request = useApi<MyFlightsPage>(
    myFlightsKey({ page, limit: PAGE_SIZE }),
    initialData ? { fallbackData: initialData, revalidateOnMount: false } : undefined,
  );
  const { data, error, isLoading, mutate } = request;
  const friendly = error ? toFriendlyError(error) : null;

  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, data.totalPages);
    if (page > lastPage) router.replace(myFlightsHref(lastPage));
  }, [data, page, router]);

  return (
    <>
      <PageHeader
        title={t('myFlights')}
        description={t('viewAllFlightsOperatedByYour')}
        action={<NewFlightAction deactivated={deactivated} />}
      />

      {!data && isLoading ? (
        <div aria-busy="true" aria-label={t('myFlights')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!data && friendly ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadYourFlights')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void mutate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && friendly ? (
        <Alert
          variant="warning"
          title={t('yourFlightListMayBeOut')}
          hint={friendly.hint}
          onRetry={() => void mutate()}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && data.items.length === 0 ? (
        <EmptyState
          title={t('noFlightsYet')}
          description={t('flightsYouCreateForYourAirline')}
          action={deactivated ? undefined : { label: t('createAFlight'), href: '/airline/flights/new' }}
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className={styles.flightsList} aria-label={t('myFlights')}>
            {data.items.map((flight) => <li key={flight.id}><FlightCard flight={flight} /></li>)}
          </ul>
          {data.totalPages > 1 ? (
            <nav className={styles.flightPagination} aria-label={t('flightPages')}>
              {page > 1 ? <Link className="btn" href={myFlightsHref(page - 1)} aria-label={t('previousPage')}>{t('previous')}</Link> : <span />}
              <span>{t('pagePageOfTotalpages', { page: data.page, totalPages: data.totalPages })}</span>
              {page < data.totalPages ? <Link className="btn" href={myFlightsHref(page + 1)} aria-label={t('nextPage')}>{t('next')}</Link> : <span />}
            </nav>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function FlightCard({ flight }: { flight: MyFlight }) {
  const t = useTranslations('myFlightsList');
  return (
    <article className={`card ${styles.flightCard}`}>
      <header className={styles.flightHeader}>
        <div>
          <h2 className={styles.flightTitle}>
            <Link href={`/airline/flights/${encodeURIComponent(flight.id)}`} aria-label={t('viewFlightFlightnumber', { flightNumber: flight.flightNumber })}>
              {flight.flightNumber}
            </Link>
          </h2>
          <p className={styles.flightRoute}>{t('departureairportToArrivalairport', { departureAirport: flight.departureAirport, arrivalAirport: flight.arrivalAirport })}</p>
        </div>
        <StatusBadge status={flight.status} />
      </header>
      <dl className={styles.flightSchedule}>
        <div>
          <dt>{t('departure')}</dt>
          <dd><time dateTime={flight.departureAt}>{formatInZone(flight.departureAt, flight.departureTimeZone, { showZone: true })}</time></dd>
        </div>
        <div>
          <dt>{t('arrival')}</dt>
          <dd><time dateTime={flight.arrivalAt}>{formatInZone(flight.arrivalAt, flight.arrivalTimeZone, { showZone: true })}</time></dd>
        </div>
      </dl>
      <div className={styles.flightActions}>
        <Link
          className="btn btn-sm"
          href={`/airline/flights/${encodeURIComponent(flight.id)}/bookings`}
          aria-label={t('viewBookingsAndPassengersForFlight', { flightNumber: flight.flightNumber })}
        >
          {t('bookingsAndPassengers')}
        </Link>
      </div>
    </article>
  );
}
