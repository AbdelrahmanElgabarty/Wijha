import type { Metadata } from 'next';
import { HotelReservationsClient } from '@/features/hotels/moderator/HotelReservationsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Reservations | ${SITE_NAME}` };

export default function HotelReservationsPage() {
  return <HotelReservationsClient />;
}
