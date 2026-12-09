import type { Metadata } from 'next';
import { AirlineProfile } from '@/features/airline/components/AirlineProfile';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Airline profile | ${SITE_NAME}` };

export default function AirlineProfilePage() {
  return <AirlineProfile />;
}
