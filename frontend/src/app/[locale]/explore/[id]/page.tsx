import { toLocale } from '@/i18n/locales';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { loadPlaceNames, loadPublicItinerary } from '@/features/itineraries/explore/publicData';
import { PublicItineraryView } from '@/features/itineraries/explore/PublicItineraryView';
import { siteNameFor } from '@/lib/brand';

/**
 * ITN-21: a public itinerary, statically generated on its first visit and then served from the cache (ISR).
 * The owner making it private, public or deleting it drops the cached page at once (`refreshPublicPage`).
 * Other changes (an edit, an admin hiding it) show after 60 seconds plus one visit. Only public data is
 * cached; no cookies are sent.
 * The number must be written out here: Next.js reads it without running the file.
 */
export const revalidate = 60;

/** No trip is built ahead of time. */
export function generateStaticParams(): Array<{ id: string }> {
  return [];
}

type Params = Promise<{ id: string; locale?: string }>;


/** The same requests serve generateMetadata and the page: Next.js runs each once per render. */
async function load(params: Params) {
  const trip = await loadPublicItinerary((await params).id);
  if (!trip) notFound();
  return { trip, names: await loadPlaceNames(trip.countryCodes) };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: 'pageMeta' });
  const { trip, names } = await load(params);
  const countries = trip.countryCodes.map(names.country).join(', ');
  const description = trip.days.length > 0
    ? t('aDaysDayTripToCountries', { days: trip.days.length, countries, name: trip.author.name })
    : t('aTripNoDaysYetTo', { countries, name: trip.author.name });
  const photo = trip.days.flatMap((day) => day.activities).flatMap((activity) => activity.images)[0];
  return {
    title: `${trip.title} | ${t('explore')} | ${siteNameFor(locale)}`,
    description,
    authors: [{ name: trip.author.name }],
    alternates: { canonical: `/explore/${trip.id}` },
    openGraph: {
      type: 'article',
      title: trip.title,
      description,
      siteName: siteNameFor(locale),
      images: photo ? [{ url: photo.url, alt: trip.title }] : undefined,
    },
  };
}

export default async function PublicItineraryPage({ params }: { params: Params }) {
  setRequestLocale(toLocale((await params).locale));
  const { trip, names } = await load(params);
  return <PublicItineraryView trip={trip} names={names} />;
}
