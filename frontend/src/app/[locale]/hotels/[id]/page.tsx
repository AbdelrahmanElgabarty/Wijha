import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hotelDetailsKey, type HotelDetails } from '@/api/hotels';
import { ApiError, isNotFoundError } from '@/lib/api';
import { serverApi } from '@/lib/serverApi';
import { HotelDetailsClient } from '@/features/hotels/HotelDetailsClient';
import { stayDateError } from '@/features/hotels/hotelDetails';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = {
  title: `Hotel details | ${SITE_NAME}`,
  description: 'Photos, amenities, room types, guest reviews and the cancellation policy of this hotel.',
};

type SearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

export default async function HotelDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const checkIn = firstValue(query.checkIn);
  const checkOut = firstValue(query.checkOut);
  const validStay = Boolean(checkIn && checkOut && !stayDateError(checkIn, checkOut));
  let initialHotel: HotelDetails | undefined;

  try {
    const result = await serverApi<HotelDetails>(
      hotelDetailsKey(id, validStay ? { checkIn, checkOut, page: 1, limit: 10 } : undefined),
    );
    if (result.ok) initialHotel = result.data;
  } catch (error) {
    if (error instanceof ApiError && isNotFoundError(error)) notFound();
    if (!(error instanceof ApiError || error instanceof TypeError)) throw error;
  }

  return (
    <HotelDetailsClient
      key={`${id}:${checkIn}:${checkOut}`}
      id={id}
      checkIn={checkIn}
      checkOut={checkOut}
      initialHotel={initialHotel}
    />
  );
}
