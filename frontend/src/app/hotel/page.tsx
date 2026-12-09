import type { Metadata } from 'next';
import { HotelHomeClient } from '@/features/hotels/moderator/HotelHomeClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Hotel | ${SITE_NAME}` };

export default async function HotelPage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelHomeClient initialHotelId={hotelId} initialProfile={profile} />;
}
