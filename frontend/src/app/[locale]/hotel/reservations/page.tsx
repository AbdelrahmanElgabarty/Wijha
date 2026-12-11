import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelReservationsClient } from '@/features/hotels/moderator/HotelReservationsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'reservations');
}

export default function HotelReservationsPage() {
  return <HotelReservationsClient />;
}
