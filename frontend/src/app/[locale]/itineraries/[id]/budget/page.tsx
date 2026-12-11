import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ItineraryBudget } from '@/features/itineraries/components/ItineraryBudget';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'itineraryBudget');
}

/** The budget tab of a private itinerary (ITN-14, ITN-16). */
export default async function ItineraryBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <ItineraryBudget id={id} />
    </RequireRole>
  );
}
