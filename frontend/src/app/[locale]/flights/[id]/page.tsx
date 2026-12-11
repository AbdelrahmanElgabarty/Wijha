import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { flightDetailsKey, type FlightDetails } from '@/api/flights';
import { ApiError, isNotFoundError } from '@/lib/api';
import { serverApi } from '@/lib/serverApi';
import { FlightDetailsClient } from '@/features/flights/FlightDetailsClient';
import { passengersFrom } from '@/features/flights/flightDetails';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'flightDetails', 'timesInEachAirportsLocalTime');
}

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * FLT-17: the public flight page. The server asks the public `GET /api/flights/:id` first, so the
 * flight is in the first HTML; an unknown flight is the friendly not-found route. A 401 or a failed
 * server call falls back to the client, which retries the same endpoint with Retry.
 */
export default async function FlightDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  let initialFlight: FlightDetails | undefined;

  try {
    const result = await serverApi<FlightDetails>(flightDetailsKey(id));
    if (result.ok) initialFlight = result.data;
  } catch (error) {
    if (error instanceof ApiError && isNotFoundError(error)) notFound();
    if (!(error instanceof ApiError || error instanceof TypeError)) throw error;
  }

  return (
    <FlightDetailsClient
      key={id}
      id={id}
      passengers={passengersFrom(query.passengers)}
      initialFlight={initialFlight}
    />
  );
}
