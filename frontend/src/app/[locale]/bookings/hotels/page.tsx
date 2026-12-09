import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { HotelReservationsList } from '@/features/hotels/HotelReservationsList';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `My hotel reservations | ${SITE_NAME}` };

export default function HotelReservationsPage() {
  return (
    <RequireRole roles={['USER']}>
      <HotelReservationsList />
    </RequireRole>
  );
}
