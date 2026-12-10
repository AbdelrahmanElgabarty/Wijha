import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { BookingsClient } from './BookingsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Bookings | Admin | ${SITE_NAME}` };

export default function BookingsPage() {
  return <RequireRole roles={['ADMIN']}><BookingsClient /></RequireRole>;
}
