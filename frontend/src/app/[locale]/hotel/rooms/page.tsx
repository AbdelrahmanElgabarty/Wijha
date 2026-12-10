import type { Metadata } from 'next';
import { RoomsList } from '@/features/hotels/rooms/RoomsList';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = {
  title: `Rooms | Hotel | ${SITE_NAME}`,
  robots: { index: false },
};

/** HTL-03: the moderator's rooms. The /hotel layout lets only hotel moderators in; this page takes priority over /hotel/[section]. */
export default function HotelRoomsPage() {
  return <RoomsList />;
}
