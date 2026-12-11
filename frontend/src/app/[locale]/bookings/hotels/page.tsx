import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { HotelReservationsList } from '@/features/hotels/HotelReservationsList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'myHotelReservations');
}

export default function HotelReservationsPage() {
  return (
    <RequireRole roles={['USER']}>
      <HotelReservationsList />
    </RequireRole>
  );
}
