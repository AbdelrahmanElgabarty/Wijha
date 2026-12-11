import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ItineraryList } from '@/features/itineraries/components/ItineraryList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'myItineraries');
}

/** ITN-03: /itineraries, for travellers. */
export default function ItinerariesPage() {
  return (
    <RequireRole roles={['USER']}>
      <ItineraryList />
    </RequireRole>
  );
}
