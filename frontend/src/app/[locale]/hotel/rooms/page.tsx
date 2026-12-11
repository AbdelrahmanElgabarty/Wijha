import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RoomsList } from '@/features/hotels/rooms/RoomsList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return { ...(await pageMetadata(params, 'roomsHotel')), robots: { index: false } };
}

/** HTL-03: the moderator's rooms. The /hotel layout lets only hotel moderators in; this page takes priority over /hotel/[section]. */
export default function HotelRoomsPage() {
  return <RoomsList />;
}
