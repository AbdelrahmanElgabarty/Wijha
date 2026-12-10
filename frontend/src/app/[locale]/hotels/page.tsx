import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { Spinner } from '@/components/Spinner';
import { HotelSearch } from '@/features/hotels/HotelSearchClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = {
  title: `Hotels | ${SITE_NAME}`,
  description: 'Search hotels by city or country and dates, then narrow the results by price and guest rating.',
};

export default function HotelsPage() {
  // HotelSearch reads the filters with useSearchParams, which needs a Suspense boundary in the App Router.
  return (
    <>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Hotels' }]} />
      <PageHeader
        title="Find a hotel"
        description="Search by city or country, then narrow the results by price and guest rating."
      />
      <Suspense fallback={<Spinner label="Loading hotel search" />}>
        <HotelSearch />
      </Suspense>
    </>
  );
}
