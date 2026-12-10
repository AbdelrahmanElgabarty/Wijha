import type { Metadata } from 'next';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Flight not found | ${SITE_NAME}` };

/**
 * FLT-17: an unknown or removed flight (or one whose airline is no longer active) is a friendly
 * flight-specific not-found, not the generic page. Only this segment uses it.
 */
export default function FlightNotFound() {
  return (
    <>
      <PageHeader
        title="Flight not found"
        description="This flight may have been removed, or the link is wrong. Search again to find another flight."
      />
      <EmptyState
        icon="✈️"
        title="No flight here"
        description="Check the address, or search for flights on another route or date."
        action={{ label: 'Search flights', href: '/flights' }}
      />
    </>
  );
}
