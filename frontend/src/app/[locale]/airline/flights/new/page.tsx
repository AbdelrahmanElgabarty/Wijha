import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { CreateFlightForm } from '@/features/airline/components/CreateFlightForm';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `New flight | ${SITE_NAME}` };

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
