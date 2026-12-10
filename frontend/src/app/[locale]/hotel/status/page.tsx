import type { Metadata } from 'next';
import { HotelRoomStatusClient } from '@/features/hotels/moderator/HotelRoomStatusClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Room availability | ${SITE_NAME}` };

export default function HotelStatusPage() {
  return <HotelRoomStatusClient />;
}
