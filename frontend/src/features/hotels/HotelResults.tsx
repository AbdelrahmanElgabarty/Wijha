'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { withQuery } from '@/api/types';
import { usePaginated } from '@/api/usePaginated';
import type { HotelSearchFilters, HotelSearchItem } from '@/api/hotels';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { formatMoney } from '@/lib/formatMoney';
import { freeRangesText } from './hotelDetails';
import styles from './hotels.module.css';
import { FavouriteButton } from '@/features/favourites/FavouriteButton';

export interface HotelResultsProps {
  /** The search the URL describes; changing it starts a new list on page 1. */
  filters: HotelSearchFilters;
}

function plural(count: number, one: string, many = `${one}s`): string {
  return count === 1 ? one : many;
}

/** A five-star row that is read out as words, not as symbols. */
function stars(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(filled) + '☆'.repeat(5 - filled);
}

interface HotelCardProps {
  hotel: HotelSearchItem;
  guests: number;
  /** How many rooms the search asked for. */
  rooms: number;
  /** The stay dates of the search, carried to the hotel page so it opens with the same dates. */
  stay: { checkIn?: string; checkOut?: string };
}

/** The hotel's own page (HTL-02), with the searched dates so its rooms are already filtered. */
export function hotelPageHref(id: string, stay: { checkIn?: string; checkOut?: string }): string {
  return withQuery(`/hotels/${encodeURIComponent(id)}`, { checkIn: stay.checkIn || undefined, checkOut: stay.checkOut || undefined });
}

/** Q4: a hotel with no room free for the whole stay, only for some nights. No price: nothing can be booked for these dates. */
function PartlyFreeHotelCard({ hotel, stay }: { hotel: HotelSearchItem; stay: HotelCardProps['stay'] }) {
  const p = usePhrase();
  const t = useTranslations('hotelResults');
  const titleId = `hotel-${hotel.id}`;
  const href = hotelPageHref(hotel.id, stay);
  const ranges = p(freeRangesText(hotel.freeRanges));
  return (
    <article className={`card ${styles.hotelCard}`} aria-labelledby={titleId}>
      <div className={styles.hotelHeading}>
        <div>
          <h3 id={titleId} className={styles.hotelName}>
            <Link href={href}>{hotel.name}</Link>
          </h3>
          <p className={styles.hotelPlace}>
            {hotel.cityName}, {hotel.countryName}
          </p>
        </div>
        <p className={styles.stars} aria-label={t('starratingOutOf5Stars', { starRating: hotel.starRating })}>
          <span aria-hidden="true">{stars(hotel.starRating)}</span>
        </p>
      </div>
      <p className={styles.freeRoomsShort}>
        <span className="status-badge status-badge-warning">{t('partlyFreeRanges', { ranges })}</span>
      </p>
      <p className={styles.priceNote}>{t('noRoomIsFreeForAll')}</p>
      <p className={`row-actions ${styles.hotelLinkRow}`}>
        <Link className="btn btn-secondary" href={href} aria-label={t('seeTheFreeDatesAtName', { name: hotel.name })}>
          {t('seeFreeDates')}
        </Link>
        <FavouriteButton type="HOTEL" itemId={hotel.id} itemName={hotel.name} />
      </p>
    </article>
  );
}

function HotelCard({ hotel, guests, rooms, stay }: HotelCardProps) {
  const t = useTranslations('hotelResults');
  if (hotel.partlyFree || hotel.cheapestTotalCents === null) return <PartlyFreeHotelCard hotel={hotel} stay={stay} />;
  const total = hotel.cheapestTotalCents;
  const perNight = hotel.nights > 0 ? Math.round(total / hotel.nights) : total;
  const titleId = `hotel-${hotel.id}`;
  const href = hotelPageHref(hotel.id, stay);
  const short = hotel.enoughRooms === false;

  return (
    <article className={`card ${styles.hotelCard}`} aria-labelledby={titleId}>
      <div className={styles.hotelHeading}>
        <div>
          <h3 id={titleId} className={styles.hotelName}>
            <Link href={href}>{hotel.name}</Link>
          </h3>
          <p className={styles.hotelPlace}>
            {hotel.cityName}, {hotel.countryName}
          </p>
        </div>
        <p className={styles.stars} aria-label={t('starratingOutOf5Stars', { starRating: hotel.starRating })}>
          <span aria-hidden="true">{stars(hotel.starRating)}</span>
        </p>
      </div>

      {short ? (
        <p className={styles.freeRoomsShort}>
          {t('onlyFreeroomsFreeroomsFreeForThese', { freeRooms: hotel.freeRooms, rooms })}
        </p>
      ) : (
        <p className={styles.freeRooms}>
          {t('freeroomsFreeroomsFreeForTheseDates', { freeRooms: hotel.freeRooms })}
        </p>
      )}

      <dl className={styles.prices}>
        <div>
          <dt>{short ? t('perNightOneRoom') : t('perNight')}</dt>
          <dd className={styles.priceNight}>{formatMoney(perNight, hotel.currency)}</dd>
        </div>
        <div>
          <dt>
            {t('totalForNightsNights', { nights: hotel.nights })}
          </dt>
          <dd>{formatMoney(total, hotel.currency)}</dd>
        </div>
      </dl>

      <p className={styles.priceNote}>
        {short
          ? t('priceOfTheCheapestFreeRoom')
          : t('cheapestOptionForGuestsGuestsIn', { guests })}
      </p>

      <p className={`row-actions ${styles.hotelLinkRow}`}>
        <Link className="btn btn-secondary" href={href} aria-label={t('viewNameAndItsRooms', { name: hotel.name })}>
          {t('viewHotelAndRooms')}
        </Link>
        <FavouriteButton type="HOTEL" itemId={hotel.id} itemName={hotel.name} />
      </p>
    </article>
  );
}

/**
 * HTL-11 / HTL-12: the result list. It owns pagination (ten per page) through `usePaginated`, so the
 * URL keeps the search but not the page: a new search always starts on page 1. Prices come from the
 * backend as integer cents and are shown with `formatMoney`.
 */
export function HotelResults({ filters }: HotelResultsProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelResults');
  // HTL-11: the main list holds only hotels that fit the whole search.
  const list = usePaginated<HotelSearchItem>('/api/hotels/search', filters);
  const { data, items, error, isLoading, isValidating, page, setPage, revalidate } = list;
  const friendly = error ? toFriendlyError(error) : null;
  // An addition beyond the workbook: the hotels the search leaves out (fewer rooms than asked, or free for part of the
  // stay), from their own endpoint with their own pager, shown in a separate section. If it fails, the section is left out.
  const partlyList = usePaginated<HotelSearchItem>('/api/hotels/search/partly-available', filters);
  const partly = partlyList.items;
  const partlySettled = partlyList.data !== undefined || partlyList.error !== undefined;

  if (friendly && !data) {
    return (
      <Alert
        variant="error"
        title={t('weCouldntLoadTheHotels')}
        hint={friendly.hint}
        onRetry={friendly.retryable ? () => void revalidate() : undefined}
      >
        {friendly.message}
      </Alert>
    );
  }

  // With no full match, wait for the partly available list before choosing between it and the empty state.
  if ((!data && isLoading) || (data && data.total === 0 && !partlySettled)) {
    return (
      <section className={styles.results} aria-busy="true" aria-label={t('hotelResults')}>
        <p className={styles.resultCount}>
          <Spinner size="sm" label={t('searchingHotels2')} /> {t('searchingHotels')}
        </p>
        <div className={styles.resultsGrid}>
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} className={`card ${styles.hotelCard}`}>
              <Skeleton lines={4} />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (data && data.total === 0 && partlySettled && partly.length === 0) {
    return (
      <EmptyState
        icon="🏨"
        title={t('noHotelsMatchThisSearch')}
        description={t('tryOtherDatesFewerRoomsA')}
      />
    );
  }

  if (!data) return null;

  const nights = items[0]?.nights ?? partly[0]?.nights ?? 0;
  const rooms = filters.rooms ?? 1;

  return (
    <section className={styles.results} aria-busy={isValidating} aria-label={t('hotelResults')}>
      {friendly ? (
        <Alert
          variant="error"
          title={t('theseResultsMayBeOutOf')}
          hint={friendly.hint}
          onRetry={friendly.retryable ? () => void revalidate() : undefined}
        >
          {friendly.message}
        </Alert>
      ) : null}

      {data.total === 0 ? (
        <p className={styles.resultCount} role="status">
          <strong>{t('noHotel')}</strong> {t('hasEverythingYouAskedForOn')}
        </p>
      ) : (
      <p className={styles.resultCount} role="status">
        <strong>
          {p(`${data.total} ${plural(data.total, 'hotel')}`)}
        </strong>{t('foundForGuestsGuestsInRooms', { guests: filters.guests, rooms, nights: Math.max(nights, 0) })}
        {isValidating && !isLoading ? (
          <>
            {' '}
            <Spinner size="sm" label={t('updatingResults')} />
          </>
        ) : null}
      </p>
      )}

      <div className={styles.resultsGrid}>
        {items.map((hotel) => (
          <HotelCard
            key={hotel.id}
            hotel={hotel}
            guests={filters.guests}
            rooms={rooms}
            stay={{ checkIn: filters.checkIn, checkOut: filters.checkOut }}
          />
        ))}
      </div>

      {data.totalPages > 1 ? (
        <Pagination
          page={page}
          totalPages={data.totalPages}
          total={data.total}
          limit={data.limit}
          onPageChange={setPage}
        />
      ) : null}

      {partly.length > 0 ? (
        <section className={styles.partlyAvailable} aria-labelledby="partly-available-title">
          <h2 id="partly-available-title" className={styles.partlyAvailableTitle}>
            {t('partlyAvailableForYourDates')}
          </h2>
          <p className={styles.priceNote}>
            {t('theseHotelsDontFitYourWhole')}
          </p>
          <div className={styles.resultsGrid}>
            {partly.map((hotel) => (
              <HotelCard
                key={hotel.id}
                hotel={hotel}
                guests={filters.guests}
                rooms={rooms}
                stay={{ checkIn: filters.checkIn, checkOut: filters.checkOut }}
              />
            ))}
          </div>
          {partlyList.data && partlyList.data.totalPages > 1 ? (
            <Pagination
              page={partlyList.page}
              totalPages={partlyList.data.totalPages}
              total={partlyList.data.total}
              limit={partlyList.data.limit}
              onPageChange={partlyList.setPage}
            />
          ) : null}
        </section>
      ) : null}
    </section>
  );
}
