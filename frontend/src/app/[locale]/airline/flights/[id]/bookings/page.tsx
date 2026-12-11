import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { RequireRole } from '@/components/RequireRole';
import { FlightBookings } from '@/features/airline/components/FlightBookings';
import { flightRosterKey, type FlightRosterPage } from '@/features/airline/api';
import { ApiError } from '@/lib/api';
import { serverApi } from '@/lib/serverApi';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'flightBookings');
}

type SearchParams = Record<string, string | string[] | undefined>;

const PAGE_SIZE = 10;

function firstValue(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value : '';
}

function parsePage(value: string): number {
  const parsed = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 1;
}

function pageHref(flightId: string, page: number): string {
  const base = `/airline/flights/${encodeURIComponent(flightId)}/bookings`;
  return page > 1 ? `${base}?page=${page}` : base;
}

export default async function FlightBookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const page = parsePage(firstValue(query.page));
  let initialData: FlightRosterPage | undefined;

  try {
    const result = await serverApi<FlightRosterPage>(
      flightRosterKey(id, { page, limit: PAGE_SIZE }).replace(/^\/api/, ''),
    );
    if (result.ok) initialData = result.data;
  } catch (error) {
    if (!(error instanceof ApiError || error instanceof TypeError)) throw error;
  }

  if (initialData && page > Math.max(1, initialData.totalPages)) {
    redirect(pageHref(id, Math.max(1, initialData.totalPages)));
  }

  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <FlightBookings flightId={id} page={page} initialData={initialData} />
    </RequireRole>
  );
}