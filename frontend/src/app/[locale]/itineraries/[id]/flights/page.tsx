import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { FlightsTab } from '@/features/itineraries/flights/FlightsTab';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'itineraryFlights');
}

export default async function ItineraryFlightsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <FlightsTab id={id} />
    </RequireRole>
  );
}
