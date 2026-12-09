import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AuditLogsClient } from './AuditLogsClient';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Audit logs | Admin | ${SITE_NAME}` };

export default function AuditLogsPage() {
  return <RequireRole roles={['ADMIN']}><AuditLogsClient /></RequireRole>;
}
