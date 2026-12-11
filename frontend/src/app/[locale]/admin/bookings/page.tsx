import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { BookingsClient } from './BookingsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'bookingsAdmin');
}

export default function BookingsPage() {
  return <RequireRole roles={['ADMIN']}><BookingsClient /></RequireRole>;
}
