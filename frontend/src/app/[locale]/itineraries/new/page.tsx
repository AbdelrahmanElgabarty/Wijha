import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { NewItinerary } from '@/features/itineraries/components/NewItinerary';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'newItinerary');
}

export default function NewItineraryPage() {
  return (
    <RequireRole roles={['USER']}>
      <NewItinerary />
    </RequireRole>
  );
}
