'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { ActionTiles } from '@/components/ActionTiles';
import { useAuth } from '@/components/AuthProvider';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { useApi } from '@/api/useApi';
import { hotelProfileKey, type HotelProfile } from '@/api/hotels';
import { useCityNames } from '@/features/itineraries/useCities';
import { useCountries } from '@/features/itineraries/useCountries';
import styles from './hotelModerator.module.css';

export function HotelHomeClient({
  initialHotelId,
  initialProfile,
}: {
  initialHotelId: string | null;
  initialProfile?: HotelProfile;
}) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelHomeClient');
  const tiles = useTranslations('hotelHome');
  const { user, loading } = useAuth();
  const cityName = useCityNames();
  const { nameOf: countryName } = useCountries();
  const hotelId =
    user?.role === 'HOTEL_MODERATOR' ? user.hotelId : loading ? initialHotelId ?? undefined : undefined;
  const hasInitial = Boolean(hotelId && hotelId === initialHotelId && initialProfile);
  const { data: hotel, error, isLoading, mutate } = useApi<HotelProfile>(
    hotelId ? hotelProfileKey(hotelId) : null,
    hasInitial ? { fallbackData: initialProfile } : undefined,
  );

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel') }]} />
      <PageHeader title={t('hotelOverview')} description={t('manageYourHotelProfileAndDay')} />
      {!hotelId ? (
        <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>
      ) : isLoading && !hotel ? (
        <div role="status" aria-busy="true">
          {t('loadingYourHotel')}
          <Skeleton lines={3} />
        </div>
      ) : error ? (
        <Alert
          variant="error"
          hint={toFriendlyError(error).hint}
          onRetry={toFriendlyError(error).retryable ? () => void mutate() : undefined}
        >
          {toFriendlyError(error).message}
        </Alert>
      ) : hotel ? (
        <Card>
          <div className={styles.hotelSummary}>
            <div>
              <p className={styles.eyebrow}>{t('yourHotel')}</p>
              <h2>{hotel.name}</h2>
              <p>{hotel.address}</p>
              <p>
                {cityName(hotel.cityId)}, {countryName(hotel.countryCode)}
              </p>
            </div>
            <Link className="btn btn-primary" href="/hotel/profile">
              {t('editProfile')}
            </Link>
          </div>
          <p className={styles.description}>{hotel.description}</p>
        </Card>
      ) : (
        <Alert variant="error" hint={t('tryLoadingTheHotelProfileAgain')}>
          {t('yourHotelProfileCouldNotBe')}
        </Alert>
      )}
      <section className={styles.destinationSection} aria-labelledby="hotel-pages-heading">
        <h2 id="hotel-pages-heading">{t('hotelManagement')}</h2>
        <ActionTiles
          label={tiles('tilesLabel')}
          tiles={[
            { href: '/hotel/profile', icon: 'profile', title: tiles('profileTitle'), description: tiles('profileText') },
            { href: '/hotel/rooms', icon: 'rooms', title: tiles('roomsTitle'), description: tiles('roomsText') },
            { href: '/hotel/status', icon: 'calendar', title: tiles('statusTitle'), description: tiles('statusText') },
            { href: '/hotel/policies', icon: 'policy', title: tiles('policiesTitle'), description: tiles('policiesText') },
            { href: '/hotel/reservations', icon: 'list', title: tiles('reservationsTitle'), description: tiles('reservationsText') },
            { href: '/hotel/reviews', icon: 'star', title: tiles('reviewsTitle'), description: tiles('reviewsText') },
          ]}
        />
      </section>
    </>
  );
}
