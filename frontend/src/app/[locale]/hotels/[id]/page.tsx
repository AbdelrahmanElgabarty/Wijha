import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hotelDetailsKey, type HotelDetails } from '@/api/hotels';
import { ApiError, isNotFoundError } from '@/lib/api';
import { serverApi } from '@/lib/serverApi';
import { HotelDetailsClient } from '@/features/hotels/HotelDetailsClient';
import { stayDateError } from '@/features/hotels/hotelDetails';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'hotelDetails', 'photosAmenitiesRoomTypesGuestReviews');
}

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
