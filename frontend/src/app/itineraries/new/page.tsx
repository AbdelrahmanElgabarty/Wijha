import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { NewItinerary } from '@/features/itineraries/components/NewItinerary';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `New itinerary | ${SITE_NAME}` };

export default function NewItineraryPage() {
  return (
    <RequireRole roles={['USER']}>
      <NewItinerary />
    </RequireRole>
  );
}
