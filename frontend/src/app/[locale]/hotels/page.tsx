import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { HotelSearch } from '@/features/hotels/HotelSearchClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'hotels', 'searchHotelsByCityOrCountry');
}

export default function HotelsPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('hotelsPage');
  // HotelSearch reads the filters with useSearchParams, which needs a Suspense boundary in the App Router.
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('hotels') }]} />
      <PageHeader
        title={t('findAHotel')}
        description={t('searchByCityOrCountryThen')}
      />
      <Suspense fallback={<Spinner label={t('loadingHotelSearch')} />}>
        <HotelSearch />
      </Suspense>
    </>
  );
}
