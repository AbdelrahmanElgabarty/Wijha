import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { ExploreSearch } from '@/features/itineraries/explore/ExploreSearch';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'exploreItineraries', 'searchTripsThatOtherTravellersHave');
}

/** ITN-21: open to guests. The page itself is static; the search runs in the browser. */
export default function ExplorePage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('explorePage');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('explore') }]} />
      <PageHeader title={t('exploreItineraries')} description={t('tripsThatTravellersHaveMadePublic')} />
      {/* ExploreSearch reads the filters with useSearchParams, which needs a Suspense boundary. */}
      <Suspense fallback={<Spinner label={t('loadingSearch')} />}>
        <ExploreSearch />
      </Suspense>
    </>
  );
}
