import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { AirlineProfile } from '@/features/airline/components/AirlineProfile';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'airlineProfile');
}

export default function AirlineProfilePage() {
  return <AirlineProfile />;
}
