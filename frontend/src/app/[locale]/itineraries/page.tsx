import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ItineraryList } from '@/features/itineraries/components/ItineraryList';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `My itineraries | ${SITE_NAME}` };

/** ITN-03: /itineraries, for travellers. */
export default function ItinerariesPage() {
  return (
    <RequireRole roles={['USER']}>
      <ItineraryList />
    </RequireRole>
  );
}
