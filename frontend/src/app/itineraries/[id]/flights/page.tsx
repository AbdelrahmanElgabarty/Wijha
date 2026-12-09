import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { FlightsTab } from '@/features/itineraries/flights/FlightsTab';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Itinerary flights | ${SITE_NAME}` };

export default async function ItineraryFlightsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <FlightsTab id={id} />
    </RequireRole>
  );
}
