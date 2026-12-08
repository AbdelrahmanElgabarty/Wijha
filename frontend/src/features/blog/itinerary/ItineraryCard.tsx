'use client';

import type { PostItinerary } from '@/api/blog';
import { formatCalendarDate, formatDayCount } from '@/features/itineraries/format';
import { useCountries } from '@/features/itineraries/useCountries';
import styles from '../blog.module.css';

/**
 * BLG-13 (bonus): the itinerary attached to a post, as a summary card. The backend sends it only while the itinerary
 * is public, so readers never see a private one. Country codes are shown as names once the country list has loaded.
 */
export function ItineraryCard({ itinerary }: { itinerary: PostItinerary }) {
  const { nameOf } = useCountries();
  return (
    <section className={styles.itineraryCard} aria-labelledby="post-itinerary-heading">
      <p className={styles.meta}>Trip itinerary</p>
      <h2 id="post-itinerary-heading" className={styles.itineraryTitle}>{itinerary.title}</h2>
      <p className={styles.meta}>
        {itinerary.countryCodes.map(nameOf).join(', ')} · from {formatCalendarDate(itinerary.startDate)} · {formatDayCount(itinerary.dayCount)}
      </p>
    </section>
  );
}
