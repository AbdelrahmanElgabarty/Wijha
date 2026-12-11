import { pageMetadata } from '@/i18n/metadata';
import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AuditLogsClient } from './AuditLogsClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'auditLogsAdmin');
}

export default function AuditLogsPage() {
  return <RequireRole roles={['ADMIN']}><AuditLogsClient /></RequireRole>;
}
