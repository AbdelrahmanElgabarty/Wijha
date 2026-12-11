import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelPoliciesClient } from '@/features/hotels/moderator/HotelPoliciesClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'policies');
}

export default async function HotelPoliciesPage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelPoliciesClient initialHotelId={hotelId} initialProfile={profile} />;
}
