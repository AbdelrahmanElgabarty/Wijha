import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ReportsClient } from './ReportsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Reports | Admin | ${SITE_NAME}` };

export default function ReportsPage() {
  return <RequireRole roles={['ADMIN']}><ReportsClient /></RequireRole>;
}
