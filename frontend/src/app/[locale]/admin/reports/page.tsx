import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { ReportsClient } from './ReportsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'reportsAdmin');
}

export default function ReportsPage() {
  return <RequireRole roles={['ADMIN']}><ReportsClient /></RequireRole>;
}
