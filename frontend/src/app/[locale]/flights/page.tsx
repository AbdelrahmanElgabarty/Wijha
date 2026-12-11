import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { FlightSearch } from '@/features/flights/FlightSearch';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'flights', 'searchOneWayAndRoundTrip');
}

export default function FlightsPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('flightsPage');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('flights') }]} />
      <PageHeader
        title={t('flights')}
        description={t('searchOneWayAndRoundTrip')}
      />
      {/* useSearchParams needs a Suspense boundary in the App Router. */}
      <Suspense fallback={<Spinner label={t('loadingFlightSearch')} />}>
        <FlightSearch />
      </Suspense>
    </>
  );
}
