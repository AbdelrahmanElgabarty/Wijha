import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { AirlineHome } from '@/features/airline/components/AirlineHome';
import { loadAirlineHome } from '@/features/airline/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'airline');
}

export default async function AirlinePage() {
  return <AirlineHome initial={await loadAirlineHome()} />;
}
