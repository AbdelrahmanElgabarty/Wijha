import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { CreateFlightForm } from '@/features/airline/components/CreateFlightForm';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'newFlight');
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : undefined);

/** `?from=JFK&to=CAI` pre-fills the airports ("Create the return flight", final test C2). */
export default async function NewFlightPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <CreateFlightForm from={one(params.from)} to={one(params.to)} />
    </RequireRole>
  );
}
