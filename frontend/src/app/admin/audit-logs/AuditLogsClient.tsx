'use client';

import { adminAuditLogsPath, type AuditLogEntry } from '@/api/admin';
import { usePaginated } from '@/api/usePaginated';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { formatInZone } from '@/lib/formatInZone';
import styles from './auditLogs.module.css';

/** "REPORT_DISMISSED" becomes "Report dismissed"; the backend may add actions at any time. */
function actionWords(action: string) {
  const words = action.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function Details({ details }: { details: AuditLogEntry['details'] }) {
  const entries = Object.entries(details ?? {});
  if (!entries.length) return <>—</>;
  return <dl className={styles.details}>
    {entries.map(([key, value]) => <div key={key}>
      <dt className="field-hint">{key}</dt>
      <dd>{typeof value === 'string' ? value : JSON.stringify(value)}</dd>
    </div>)}
  </dl>;
}

const columns: TableColumn<AuditLogEntry>[] = [
  { id: 'created', header: 'When', cell: ({ createdAt }) =>
    <time dateTime={createdAt}>{formatInZone(createdAt, 'UTC', { showZone: true })}</time> },
  { id: 'action', header: 'Action', cell: (entry) => actionWords(entry.action) },
  { id: 'actor', header: 'Actor ID', cell: (entry) => entry.actorId },
  { id: 'type', header: 'Target type', cell: (entry) => entry.targetType },
  { id: 'target', header: 'Target ID', cell: (entry) => entry.targetId },
  { id: 'details', header: 'Details', cell: (entry) => <Details details={entry.details} /> },
];

export function AuditLogsClient() {
  const { user, loading } = useAuth();
  return !loading && user?.role === 'ADMIN' && user.status === 'ACTIVE' && !user.mustChangePassword
    ? <AuditLogList key={user.id} /> : null;
}

function AuditLogList() {
  const list = usePaginated<AuditLogEntry>(adminAuditLogsPath);

  return <div className={styles.page}>
    <Breadcrumbs items={[{ label: 'Admin', href: '/admin' }, { label: 'Audit logs' }]} />
    <PageHeader title="Audit logs" description="Administrator actions, newest first. This list is read-only." />
    <Card>
      <DataTable caption="Audit log entries" columns={columns} rows={list.items} rowKey={(entry) => entry.id}
        isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()}
        emptyTitle="No audit log entries" />
      {!list.error && list.data && list.data.total > 0 && <Pagination {...list.data} onPageChange={list.setPage} />}
    </Card>
  </div>;
}
