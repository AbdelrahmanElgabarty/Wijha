'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { partlyFreeHotelRoomsKey, type PartlyFreeHotelRooms } from '@/api/hotels';
import { withQuery } from '@/api/types';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { formatMoney } from '@/lib/formatMoney';
import { freeRangeLabel, guestLimitText, roomTitle } from './hotelDetails';
import styles from './hotel-details.module.css';

/**
 * Q4 (live-test plan, option A): rooms free for only PART of the searched stay. Each shows its free dates and is
 * marked as not bookable for these dates: it has no checkbox, and booking still needs every night free (HTL-11).
 * Each free part links to the same page with those dates, where the room can be booked. Shows nothing when no room
 * is partly free, so the normal room list is unchanged.
 */
export function PartlyFreeRooms({
  hotelId,
  checkIn,
  checkOut,
  mode,
}: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  mode: 'preview' | 'booking';
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('partlyFreeRooms');
  const result = useApi<PartlyFreeHotelRooms>(partlyFreeHotelRoomsKey(hotelId, { checkIn, checkOut }));
  const page = `/hotels/${encodeURIComponent(hotelId)}${mode === 'booking' ? '/book' : ''}`;

  if (result.error) {
    const friendly = toFriendlyError(result.error);
    return (
      <Alert
        variant="warning"
        title={t('weCouldntCheckRoomsThatAre')}
        hint={friendly.hint}
        onRetry={friendly.retryable ? () => void result.mutate() : undefined}
      >
        {friendly.message}
      </Alert>
    );
  }
  const rooms = result.data?.items ?? [];
  if (rooms.length === 0) return null;

  return (
    <section className={styles.partlyFree} aria-labelledby="partly-free-title">
      <h3 id="partly-free-title">{t('partlyFreeForYourDates')}</h3>
      <p className={styles.muted}>
        {t('theseRoomsAreFreeOnSome')}
      </p>
      <div className={styles.roomGrid}>
        {rooms.map((room) => (
          <article className={`card ${styles.roomCard}`} key={room.roomId} aria-label={t('roomPartlyFree', { room: roomTitle(room) })}>
            <div className={styles.roomHeading}>
              <div>
                <h3>{roomTitle(room)}</h3>
                <p className={styles.muted}>
                  {t('bedsBedsMaxoccupancyAmountPerNight', { beds: room.beds, maxOccupancy: p(guestLimitText(room.maxOccupancy)), amount: formatMoney(room.pricePerNightCents, room.currency) })}
                </p>
              </div>
              <span className="status-badge status-badge-warning">{t('notBookableForTheseDates')}</span>
            </div>
            <ul className={styles.freeRanges}>
              {room.freeRanges.map((range) => (
                <li key={range.startDate}>
                  <strong>{p(freeRangeLabel(range))}</strong>{' '}
                  <Link href={withQuery(page, { checkIn: range.startDate, checkOut: range.endDate })}>
                    {t('searchTheseDates')}
                  </Link>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
