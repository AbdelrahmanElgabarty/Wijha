import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ItineraryBudget } from '@/features/itineraries/components/ItineraryBudget';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Itinerary budget | ${SITE_NAME}` };

/** The budget tab of a private itinerary (ITN-14, ITN-16). */
export default async function ItineraryBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <ItineraryBudget id={id} />
    </RequireRole>
  );
}
