'use client';

import Link from 'next/link';
import { partlyFreeHotelRoomsKey, type PartlyFreeHotelRooms } from '@/api/hotels';
import { withQuery } from '@/api/types';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { formatMoney } from '@/lib/formatMoney';
import { toFriendlyError } from '@/lib/apiError';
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
  const result = useApi<PartlyFreeHotelRooms>(partlyFreeHotelRoomsKey(hotelId, { checkIn, checkOut }));
  const page = `/hotels/${encodeURIComponent(hotelId)}${mode === 'booking' ? '/book' : ''}`;

  if (result.error) {
    const friendly = toFriendlyError(result.error);
    return (
      <Alert
        variant="warning"
        title="We couldn’t check rooms that are free for part of your stay"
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
      <h3 id="partly-free-title">Partly free for your dates</h3>
      <p className={styles.muted}>
        These rooms are free on some of your nights only, so they can’t be booked for these dates. Pick one of their free
        dates to book them.
      </p>
      <div className={styles.roomGrid}>
        {rooms.map((room) => (
          <article className={`card ${styles.roomCard}`} key={room.roomId} aria-label={`${roomTitle(room)}, partly free`}>
            <div className={styles.roomHeading}>
              <div>
                <h3>{roomTitle(room)}</h3>
                <p className={styles.muted}>
                  {room.beds} {room.beds === 1 ? 'bed' : 'beds'} · {guestLimitText(room.maxOccupancy)} ·{' '}
                  {formatMoney(room.pricePerNightCents, room.currency)} per night
                </p>
              </div>
              <span className="status-badge status-badge-warning">Not bookable for these dates</span>
            </div>
            <ul className={styles.freeRanges}>
              {room.freeRanges.map((range) => (
                <li key={range.startDate}>
                  <strong>{freeRangeLabel(range)}</strong>{' '}
                  <Link href={withQuery(page, { checkIn: range.startDate, checkOut: range.endDate })}>
                    Search these dates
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
