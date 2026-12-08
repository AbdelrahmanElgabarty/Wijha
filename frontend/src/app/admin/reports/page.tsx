import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ReportsClient } from './ReportsClient';

export const metadata: Metadata = { title: 'Reports | Admin | Travel Planning and Booking Platform' };

export default function ReportsPage() {
  return <RequireRole roles={['ADMIN']}><ReportsClient /></RequireRole>;
}
