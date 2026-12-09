import type { Metadata } from 'next';
import { AirlineHome } from '@/features/airline/components/AirlineHome';
import { loadAirlineHome } from '@/features/airline/server';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Airline | ${SITE_NAME}` };

export default async function AirlinePage() {
  return <AirlineHome initial={await loadAirlineHome()} />;
}
