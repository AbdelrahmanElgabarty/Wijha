import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RequireRole } from '@/components/RequireRole';
import { HotelReservationDetails } from '@/features/hotels/HotelReservationDetails';
import { hotelBookingDetailsKey, type HotelBookingDetails } from '@/api/hotelBookings';
import { ApiError, isNotFoundError } from '@/lib/api';
import { serverApi } from '@/lib/serverApi';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'hotelReservation');
}

export default async function HotelReservationDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  let initialBooking: HotelBookingDetails | undefined;

  try {
    const result = await serverApi<HotelBookingDetails>(hotelBookingDetailsKey(id));
    if (result.ok) initialBooking = result.data;
  } catch (error) {
    if (error instanceof ApiError && isNotFoundError(error)) notFound();
    if (!(error instanceof ApiError || error instanceof TypeError)) throw error;
  }

  return (
    <RequireRole roles={['USER']}>
      <HotelReservationDetails id={id} initialBooking={initialBooking} />
    </RequireRole>
  );
}
