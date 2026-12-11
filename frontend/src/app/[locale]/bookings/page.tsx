import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { RequireRole } from '@/components/RequireRole';
import styles from '@/features/hotels/hotel-reservations.module.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'myBookings');
}

export default function BookingsPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('bookingsPage');
  return (
    <RequireRole roles={['USER']}>
      <div className={`page ${styles.page}`}>
        <PageHeader title={t('myBookings')} description={t('manageYourFlightBookingsAndHotel')} />
        <section className={`card ${styles.reservationCard}`}>
          <h2>{t('flightBookings')}</h2>
          <p>{t('reviewYourFlightsDownloadETickets')}</p>
          <Link className="btn btn-primary" href="/bookings/flights">
            {t('viewFlightBookings')}
          </Link>
        </section>
        <section className={`card ${styles.reservationCard}`}>
          <h2>{t('hotelReservations')}</h2>
          <p>{t('reviewUpcomingStaysPastTripsAnd')}</p>
          <Link className="btn btn-primary" href="/bookings/hotels">
            {t('viewHotelReservations')}
          </Link>
        </section>
      </div>
    </RequireRole>
  );
}
