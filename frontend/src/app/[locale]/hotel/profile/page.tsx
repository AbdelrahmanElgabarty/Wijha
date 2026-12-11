import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelProfileClient } from '@/features/hotels/moderator/HotelProfileClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'hotelProfile');
}

export default async function HotelProfilePage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelProfileClient initialHotelId={hotelId} initialProfile={profile} />;
}
