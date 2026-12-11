import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';

export type ItinerarySection = 'days' | 'hotels' | 'flights' | 'bookings' | 'budget';

/** The tabs of one itinerary. Another tab is one more row in this list. */
const SECTIONS: ReadonlyArray<{ id: ItinerarySection; label: string; suffix: string }> = [
  { id: 'days', label: 'Days', suffix: '' },
  { id: 'hotels', label: 'Hotels', suffix: '/hotels' },
  { id: 'flights', label: 'Flights', suffix: '/flights' },
  { id: 'bookings', label: 'Bookings', suffix: '/bookings' },
  { id: 'budget', label: 'Budget', suffix: '/budget' },
];

/**
 * Each tab is its own page, so these are links (with `aria-current`), not ARIA tabs. They are drawn as one row of
 * tabs (scrolling sideways on a narrow phone) so they read as this trip's navigation, not as action buttons.
 */
export function ItineraryTabs({ id, current }: { id: string; current: ItinerarySection }) {
  const p = usePhrase();
  const t = useTranslations('itineraryTabs');
  return (
    <nav className="itinerary-tabs" aria-label={t('itinerarySections')}>
      {SECTIONS.map((section) => (
        <Link key={section.id} className="itinerary-tab" href={`/itineraries/${id}${section.suffix}`} aria-current={section.id === current ? 'page' : undefined}>
          {p(section.label)}
        </Link>
      ))}
    </nav>
  );
}
