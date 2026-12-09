import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { BookingsTab } from '@/features/itineraries/bookings/BookingsTab';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Itinerary bookings | ${SITE_NAME}` };

export default async function ItineraryBookingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <BookingsTab id={id} />
    </RequireRole>
  );
}
