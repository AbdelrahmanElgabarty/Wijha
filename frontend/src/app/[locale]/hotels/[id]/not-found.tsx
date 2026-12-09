import type { Metadata } from 'next';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Hotel not found | ${SITE_NAME}` };

/** An unknown or deactivated hotel gets a hotel-specific not-found, like the flight page, not the generic one. */
export default function HotelNotFound() {
  return (
    <>
      <PageHeader title="Hotel not found" description="This hotel may have been removed, or the link is wrong. Search again to find another hotel." />
      <EmptyState
        icon="🏨"
        title="No hotel here"
        description="Check the address, or search for hotels in another city or on other dates."
        action={{ label: 'Search hotels', href: '/hotels' }}
      />
    </>
  );
}
