import type { Metadata } from 'next';
import { HotelPoliciesClient } from '@/features/hotels/moderator/HotelPoliciesClient';
import { loadModeratorHotelProfile } from '@/features/hotels/moderator/hotelModeratorServer';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Policies | ${SITE_NAME}` };

export default async function HotelPoliciesPage() {
  const { hotelId, profile } = await loadModeratorHotelProfile();
  return <HotelPoliciesClient initialHotelId={hotelId} initialProfile={profile} />;
}
