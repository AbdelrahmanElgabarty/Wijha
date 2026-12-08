import type { Metadata } from 'next';
import { RequireRole } from '@/components/RequireRole';
import { AuditLogsClient } from './AuditLogsClient';

export const metadata: Metadata = { title: 'Audit logs | Admin | Travel Planning and Booking Platform' };

export default function AuditLogsPage() {
  return <RequireRole roles={['ADMIN']}><AuditLogsClient /></RequireRole>;
}
