import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RoomDetail } from '@/features/hotels/rooms/RoomDetail';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'roomHotel')), robots: { index: false } };
}

/** HTL-03..06: one room: details, availability, blocked dates, sale status and deletion. */
export default async function HotelRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <RoomDetail roomId={roomId} />;
}
