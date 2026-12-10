import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { EditItinerary } from '@/features/itineraries/components/EditItinerary';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Edit itinerary | ${SITE_NAME}` };

export default async function EditItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <EditItinerary id={id} />
    </RequireRole>
  );
}
