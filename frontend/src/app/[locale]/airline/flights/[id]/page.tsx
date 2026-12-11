import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { FlightManage } from '@/features/airline/components/FlightManage';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'manageFlight');
}

export default async function ManageFlightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireRole roles={['AIRLINE_MODERATOR']}>
      <FlightManage flightId={id} />
    </RequireRole>
  );
}
