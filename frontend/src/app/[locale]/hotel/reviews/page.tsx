import type { Metadata } from 'next';
import { HotelModeratorReviewsClient } from '@/features/hotels/moderator/HotelModeratorReviewsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Reviews | ${SITE_NAME}` };

export default function HotelReviewsPage() {
  return <HotelModeratorReviewsClient />;
}
