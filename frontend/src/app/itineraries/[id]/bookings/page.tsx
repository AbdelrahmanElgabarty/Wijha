import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { BookingsTab } from '@/features/itineraries/bookings/BookingsTab';

export const metadata: Metadata = { title: 'Itinerary bookings | Travel Planning and Booking Platform' };

export default async function ItineraryBookingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['USER']}>
      <BookingsTab id={id} />
    </RequireRole>
  );
}
