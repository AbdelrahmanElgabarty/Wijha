import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { HotelModeratorReviewsClient } from '@/features/hotels/moderator/HotelModeratorReviewsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'reviews');
}

export default function HotelReviewsPage() {
  return <HotelModeratorReviewsClient />;
}
