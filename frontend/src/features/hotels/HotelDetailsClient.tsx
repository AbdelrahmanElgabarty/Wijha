'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import Image from 'next/image';
import Link from 'next/link';
import { useId } from 'react';
import { hotelDetailsKey, type HotelDetails } from '@/api/hotels';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { isNotFoundError } from '@/lib/api';
import { useCityNames } from '@/features/itineraries/useCities';
import { useCountries } from '@/features/itineraries/useCountries';
import { HotelReviews } from './HotelReviews';
import { HotelRoomSelection } from './HotelRoomSelection';
import { addDaysUtc, hotelStars, isRealCalendarDate, stayDateError, todayUtc } from './hotelDetails';
import styles from './hotel-details.module.css';
import { FavouriteButton } from '@/features/favourites/FavouriteButton';

interface HotelDetailsClientProps {
  id: string;
  checkIn: string;
  checkOut: string;
  initialHotel?: HotelDetails;
}

function amenityLabel(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function HotelDetailsClient({ id, checkIn, checkOut, initialHotel }: HotelDetailsClientProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelDetailsClient');
  const dateId = useId();
  const cityName = useCityNames();
  const { nameOf: countryName } = useCountries();
  const dateError = stayDateError(checkIn, checkOut);
  const validStay = Boolean(checkIn && checkOut && !dateError);
  const detail = useApi<HotelDetails>(
    hotelDetailsKey(id, validStay ? { checkIn, checkOut, page: 1, limit: 10 } : undefined),
    initialHotel ? { fallbackData: initialHotel, revalidateOnMount: false } : undefined,
  );
  const hotel = detail.data;
  const today = todayUtc();
  const minimumCheckOut = isRealCalendarDate(checkIn) ? addDaysUtc(checkIn, 1) : addDaysUtc(today, 1);
  const detailError = detail.error ? toFriendlyError(detail.error) : null;
  const notFound = isNotFoundError(detailError);

  return (
    <>
      <Breadcrumbs
        items={[
          { label: t('home'), href: '/' },
          { label: t('hotels'), href: '/hotels' },
          { label: hotel?.name ?? t('hotelDetails') },
        ]}
      />
      <PageHeader
        title={hotel?.name ?? t('hotelDetails')}
        description={hotel?.address || t('viewHotelPhotosAmenitiesPoliciesRooms')}
        // BON-02: save the hotel to my favourites (a guest is sent to log in and back).
        action={hotel ? <FavouriteButton type="HOTEL" itemId={hotel.id} itemName={hotel.name} /> : undefined}
      />

      {!hotel && detail.isLoading ? (
        <div className={styles.loading} aria-busy="true" aria-label={t('hotelDetails')}>
          <Skeleton lines={5} />
          <Skeleton lines={4} />
        </div>
      ) : null}

      {!hotel && detailError && notFound ? (
        <EmptyState
          title={t('hotelNotFound')}
          description={t('thisHotelMayHaveBeenRemoved')}
          action={{ label: t('browseHotels'), href: '/hotels' }}
        />
      ) : null}

      {!hotel && detailError && !notFound ? (
        <Alert
          variant="error"
          title={t('weCouldntLoadThisHotel')}
          hint={detailError.hint}
          onRetry={detailError.retryable ? () => void detail.mutate() : undefined}
        >
          {detailError.message}
        </Alert>
      ) : null}

      {hotel ? (
        <div className={styles.details}>
          <section className={styles.section} aria-labelledby="hotel-overview-title">
            <div className={styles.overviewHeading}>
              <div>
                <h2 id="hotel-overview-title">{t('aboutThisHotel')}</h2>
                <p className={styles.location}>{cityName(hotel.cityId)}, {countryName(hotel.countryCode)}</p>
              </div>
              <p className={styles.hotelStars} aria-label={t('starratingOutOf5HotelStars', { starRating: hotel.starRating })}>
                <span aria-hidden="true">{hotelStars(hotel.starRating)}</span>
                <span>{t('starratingStarHotel', { starRating: hotel.starRating })}</span>
              </p>
            </div>
            <p className={styles.description}>{hotel.description}</p>
            <p className={styles.address}>{hotel.address}</p>

            <h3>{t('amenities')}</h3>
            {hotel.amenities.length > 0 ? (
              <ul className={styles.amenities}>
                {hotel.amenities.map((amenity) => <li key={amenity}>{amenityLabel(amenity)}</li>)}
              </ul>
            ) : (
              <p className={styles.muted}>{t('noAmenitiesHaveBeenListed')}</p>
            )}
          </section>

          <section className={styles.section} aria-labelledby="hotel-photos-title">
            <h2 id="hotel-photos-title">{t('photos')}</h2>
            {hotel.photos.length > 0 ? (
              <ul className={styles.photos}>
                {hotel.photos.map((photo, index) => (
                  <li key={photo.id}>
                    <Image
                      src={photo.url}
                      alt={t('namePhotoIndex', { name: hotel.name, index: index + 1 })}
                      width={720}
                      height={480}
                      sizes="(max-width: 40rem) 100vw, (max-width: 64rem) 50vw, 33vw"
                      unoptimized
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t('noPhotosAreAvailableForThis')}</p>
            )}
          </section>

          <section className={styles.section} aria-labelledby="hotel-policies-title">
            <h2 id="hotel-policies-title">{t('hotelPolicies')}</h2>
            <dl className={styles.policyTimes}>
              <div>
                <dt>{t('checkIn')}</dt>
                <dd>{hotel.policies.checkInTime ?? t('notSetByTheHotel')}</dd>
              </div>
              <div>
                <dt>{t('checkOut')}</dt>
                <dd>{hotel.policies.checkOutTime ?? t('notSetByTheHotel')}</dd>
              </div>
            </dl>
            <h3>{t('cancellationPolicy')}</h3>
            {hotel.policies.cancellationTiers.length > 0 ? (
              <ul className={styles.policyList}>
                {hotel.policies.cancellationTiers.map((tier) => (
                  <li key={tier.daysBeforeThreshold}>
                    {tier.daysBeforeThreshold === 0
                      ? t('onOrBeforeCheckInRefundpercent', { refundPercent: tier.refundPercent })
                      : t('atLeastDaysbeforethresholdDaysbeforethresholdBeforeCheck', { daysBeforeThreshold: tier.daysBeforeThreshold, refundPercent: tier.refundPercent })}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.muted}>{t('noCancellationRefundsAreAvailable')}</p>
            )}
          </section>

          <section className={styles.section} aria-labelledby="hotel-availability-title">
            <h2 id="hotel-availability-title">{t('roomsAndDates')}</h2>
            <p className={styles.muted}>{t('chooseYourStayDatesToSee')}</p>
            <form className={styles.dateForm} method="get" action={`/hotels/${encodeURIComponent(id)}`}>
              <div className={styles.dateField}>
                <label htmlFor={`${dateId}-check-in`}>{t('checkIn')}</label>
                <input
                  id={`${dateId}-check-in`}
                  className="field-input"
                  type="date"
                  name="checkIn"
                  required
                  min={today}
                  defaultValue={checkIn}
                />
              </div>
              <div className={styles.dateField}>
                <label htmlFor={`${dateId}-check-out`}>{t('checkOut')}</label>
                <input
                  id={`${dateId}-check-out`}
                  className="field-input"
                  type="date"
                  name="checkOut"
                  required
                  min={minimumCheckOut}
                  defaultValue={checkOut}
                />
              </div>
              <button type="submit" className="btn btn-primary">{t('showAvailableRooms')}</button>
            </form>

            {dateError ? (
              <Alert variant="warning" title={t('checkYourStayDates')}>{dateError}</Alert>
            ) : validStay ? (
              <HotelRoomSelection
                key={`${id}:${checkIn}:${checkOut}`}
                hotelId={id}
                checkIn={checkIn}
                checkOut={checkOut}
                initialRooms={hotel.rooms ?? undefined}
                mode="preview"
              />
            ) : (
              <EmptyState
                title={t('chooseDatesToSeeFreeRooms')}
                description={t('enterCheckInAndCheckOut')}
              />
            )}
          </section>

          <HotelReviews hotelId={id} hotel={hotel} />

          <p className={styles.backLink}>
            <Link href="/hotels">{t('backToHotels')}</Link>
          </p>
        </div>
      ) : null}
    </>
  );
}
