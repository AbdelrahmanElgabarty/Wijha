import type { Metadata } from 'next';
import { HotelProfileClient } from '@/features/hotels/moderator/HotelProfileClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Hotel profile | ${SITE_NAME}` };

export default async function HotelProfilePage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelProfileClient initialHotelId={hotelId} initialProfile={profile} />;
}
