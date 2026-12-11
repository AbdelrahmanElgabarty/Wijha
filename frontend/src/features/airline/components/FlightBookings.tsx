'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type MouseEvent } from 'react';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { CABIN_LABELS } from '@/features/flights/searchParams';
import { apiFile } from '@/lib/api';
import type { FriendlyError } from '@/lib/apiError';
import {
  cabinsKey,
  type CabinPage,
  flightPassengerExportPath,
  flightRosterKey,
  type FlightRosterBooking,
  type FlightRosterPage,
} from '../api';
import { cabinSeatsRemaining } from '../flightRoster';
import styles from '../airline.module.css';

const PAGE_SIZE = 10;

export function flightBookingsPageHref(flightId: string, page: number): string {
  const base = `/airline/flights/${encodeURIComponent(flightId)}/bookings`;
  return page > 1 ? `${base}?page=${page}` : base;
}

export function FlightBookings({ flightId, page, initialData }: {
  flightId: string;
  page: number;
  initialData?: FlightRosterPage;
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightBookings');
  const router = useRouter();
  const request = useApi<FlightRosterPage>(
    flightRosterKey(flightId, { page, limit: PAGE_SIZE }),
    initialData ? { fallbackData: initialData, revalidateOnMount: false } : undefined,
  );
  const { data, error, isLoading, mutate } = request;
  const friendly = error ? toFriendlyError(error) : null;

  const cabins = useApi<CabinPage>(cabinsKey(flightId));
  const seatsRemaining = cabins.data?.items?.length
    ? cabins.data.items.map((cabin) => ({ cabinClass: cabin.cabinClass, seatsRemaining: cabin.availableSeats }))
    : cabinSeatsRemaining(data?.items ?? []);
  const [exportError, setExportError] = useState<FriendlyError | null>(null);

  // A plain link cannot renew an expired session, so the file is fetched and then saved.
  async function downloadCsv(event: MouseEvent) {
    event.preventDefault();
    setExportError(null);
    try {
      const { blob, filename } = await apiFile(flightPassengerExportPath(flightId));
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename ?? 'passengers.csv';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (failure) {
      setExportError(toFriendlyError(failure));
    }
  }

  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, data.totalPages);
    if (page > lastPage) router.replace(flightBookingsPageHref(flightId, lastPage));
  }, [data, flightId, page, router]);

  return (
    <>
      <Breadcrumbs items={[
        { label: t('home'), href: '/airline' },
        { label: t('myFlights'), href: '/airline/flights' },
        { label: t('flightBookings') },
      ]} />
      <PageHeader
        title={t('flightBookings')}
        description={t('reviewBookingsPassengersAndSeatsRemaining')}
        action={
          <a
            className="btn btn-primary"
            href={flightPassengerExportPath(flightId)}
            download
            onClick={(event) => void downloadCsv(event)}
            aria-label={t('downloadPassengerListAsCsv')}
          >
            {t('downloadPassengerCsv')}
          </a>
        }
      />

      {exportError ? (
        <Alert variant="error" title={t('weCouldntDownloadThePassengerList')} hint={exportError.hint}>
          {exportError.message}
        </Alert>
      ) : null}

      {!data && isLoading ? (
        <div aria-busy="true" aria-label={t('flightBookings')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!data && friendly ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadTheFlightBookings')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void mutate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && friendly ? (
        <Alert
          variant="warning"
          title={t('theFlightBookingsMayBeOut')}
          hint={friendly.hint}
          onRetry={() => void mutate()}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data && data.items.length === 0 ? (
        <EmptyState
          title={t('noBookingsForThisFlight')}
          description={t('confirmedOrCancelledBookingsForThis')}
          action={{ label: t('backToMyFlights'), href: '/airline/flights' }}
        />
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <section className={`card ${styles.rosterAvailability}`} aria-labelledby="seats-remaining-title">
            <h2 id="seats-remaining-title">{t('seatsRemainingByCabin')}</h2>
            <dl className={styles.rosterCabins}>
              {seatsRemaining.map(({ cabinClass, seatsRemaining }) => (
                <div key={cabinClass}>
                  <dt>{p(CABIN_LABELS[cabinClass])}</dt>
                  <dd>{seatsRemaining}</dd>
                </div>
              ))}
            </dl>
          </section>

          <ul className={styles.rosterList} aria-label={t('flightBookings')}>
            {data.items.map((booking) => <li key={booking.id}><BookingCard booking={booking} /></li>)}
          </ul>

          {data.totalPages > 1 ? (
            <nav className={styles.flightPagination} aria-label={t('bookingPages')}>
              {page > 1
                ? <Link className="btn" href={flightBookingsPageHref(flightId, page - 1)} aria-label={t('previousPage')}>{t('previous')}</Link>
                : <span />}
              <span>{t('pagePageOfTotalpages', { page: data.page, totalPages: data.totalPages })}</span>
              {page < data.totalPages
                ? <Link className="btn" href={flightBookingsPageHref(flightId, page + 1)} aria-label={t('nextPage')}>{t('next')}</Link>
                : <span />}
            </nav>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function BookingCard({ booking }: { booking: FlightRosterBooking }) {
  const p = usePhrase();
  const t = useTranslations('flightBookings');
  const reference = booking.bookingReference ?? t('legacyBooking');

  return (
    <article className={`card ${styles.rosterBooking}`}>
      <header className={styles.rosterBookingHeader}>
        <h2>{reference}</h2>
        <StatusBadge status={booking.status} />
      </header>
      <dl className={styles.rosterBookingDetails}>
        <div>
          <dt>{t('cabin')}</dt>
          <dd>{p(CABIN_LABELS[booking.cabinClass])}</dd>
        </div>
        <div>
          <dt>{t('seatsOnThisFlight')}</dt>
          <dd>{booking.seats}</dd>
        </div>
      </dl>
      <section aria-label={t('passengersForReference', { reference })} className={styles.rosterPassengers}>
        <h3>{t('passengers')}</h3>
        {booking.passengers.length ? (
          <ul>
            {booking.passengers.map((passenger, index) => (
              <li key={`${passenger.fullName}:${index}`}>
                <span>{passenger.fullName}</span>
                <span>{p(passenger.passengerType.toLowerCase())}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t('passengerDetailsAreUnavailableForThis')}</p>
        )}
      </section>
    </article>
  );
}