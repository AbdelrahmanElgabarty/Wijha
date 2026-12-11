import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelHomeClient } from '@/features/hotels/moderator/HotelHomeClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'hotel');
}

export default async function HotelPage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelHomeClient initialHotelId={hotelId} initialProfile={profile} />;
}
