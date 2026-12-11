import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelRoomStatusClient } from '@/features/hotels/moderator/HotelRoomStatusClient';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'roomAvailability');
}

export default function HotelStatusPage() {
  return <HotelRoomStatusClient />;
}
