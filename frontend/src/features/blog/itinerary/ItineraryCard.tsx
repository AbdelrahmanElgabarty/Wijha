'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { PostItinerary } from '@/api/blog';
import { formatCalendarDate, formatDayCount } from '@/features/itineraries/format';
import { useCountries } from '@/features/itineraries/useCountries';
import styles from '../blog.module.css';

/**
 * BLG-13 (bonus): the itinerary attached to a post, as a summary card. The backend sends it only while the itinerary
 * is public, so readers never see a private one. Country codes are shown as names once the country list has loaded.
 */
export function ItineraryCard({ itinerary }: { itinerary: PostItinerary }) {
  const p = usePhrase();
  const t = useTranslations('itineraryCard');
  const { nameOf } = useCountries();
  return (
    <section className={styles.itineraryCard} aria-labelledby="post-itinerary-heading">
      <p className={styles.meta}>{t('tripItinerary')}</p>
      {/* #325 follow-up: the card opens the public itinerary page. */}
      <h2 id="post-itinerary-heading" className={styles.itineraryTitle}>
        <Link href={`/explore/${encodeURIComponent(itinerary.id)}`}>{itinerary.title}</Link>
      </h2>
      <p className={styles.meta}>
        {t('valueFromDateDaycount', { value: itinerary.countryCodes.map(nameOf).join(', '), date: formatCalendarDate(itinerary.startDate), dayCount: p(formatDayCount(itinerary.dayCount)) })}
      </p>
    </section>
  );
}
