'use client';

import { useTranslations } from 'next-intl';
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

/** Ids and bookkeeping keys an admin never needs to read (final test B1: "operationId status:6b16…"). */
const HIDDEN_KEYS = new Set(['operationId', 'reportId', 'idempotencyKey']);

/** "SUSPENDED" -> "Suspended", "camelCase" -> "Camel case"; anything else as readable text. */
function words(value: string) {
  const spaced = value.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return /^[A-Z][A-Z_]+$/.test(value) ? words(value) : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(show).join(', ');
  return Object.entries(value as Record<string, unknown>).map(([key, inner]) => `${words(key)}: ${show(inner)}`).join(', ');
}

/**
 * Final test B1/B11: details as sentences, not JSON. A before/after pair becomes one row per changed field
 * ("Status: Suspended → Active"); bookkeeping ids are left out; other keys are labelled in words.
 */
export function describeDetails(details: AuditLogEntry['details']): { label: string; value: string }[] {
  const source = (details ?? {}) as Record<string, unknown>;
  const rows: { label: string; value: string }[] = [];
  const before = source.before && typeof source.before === 'object' ? (source.before as Record<string, unknown>) : null;
  const after = source.after && typeof source.after === 'object' ? (source.after as Record<string, unknown>) : null;
  if (before || after) {
    const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])];
    for (const key of keys) rows.push({ label: words(key), value: `${show(before?.[key])} → ${show(after?.[key])}` });
  }
  for (const [key, value] of Object.entries(source)) {
    if (key === 'before' || key === 'after' || HIDDEN_KEYS.has(key)) continue;
    rows.push({ label: words(key), value: show(value) });
  }
  return rows;
}

function Details({ details }: { details: AuditLogEntry['details'] }) {
  const rows = describeDetails(details);
  if (!rows.length) return <>—</>;
  return <dl className={styles.details}>
    {rows.map(({ label, value }) => <div key={label} className={styles.detailRow}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>)}
  </dl>;
}

/** Final test B11: a person or item by name, with the database id kept small for support questions. */
function Named({ name, sub, id }: { name?: string; sub?: string; id: string }) {
  const t = useTranslations('auditLogs');
  return <div className={styles.named}>
    <span className={styles.name}>{name ?? <span className={styles.gone}>{t('gone')}</span>}</span>
    {sub ? <span className={styles.sub}>{sub}</span> : null}
    <span className={styles.id} title={t('databaseId')}>{id}</span>
  </div>;
}

export function AuditLogsClient() {
  const { user, loading } = useAuth();
  return !loading && user?.role === 'ADMIN' && user.status === 'ACTIVE' && !user.mustChangePassword
    ? <AuditLogList key={user.id} /> : null;
}

function AuditLogList() {
  const tx = useTranslations('auditLogsClient');
  const t = useTranslations('auditLogs');
  const list = usePaginated<AuditLogEntry>(adminAuditLogsPath);
  // Known actions and target types are in en.json; one the backend adds later still reads as words.
  const actionLabel = (action: string) => (t.has(`action.${action}` as 'action.CONTENT_HIDDEN') ? t(`action.${action}` as 'action.CONTENT_HIDDEN') : actionWords(action));
  const typeLabel = (type: string) => {
    const key = type.toUpperCase();
    return t.has(`targetType.${key}` as 'targetType.USER') ? t(`targetType.${key}` as 'targetType.USER') : words(type);
  };
  const columns: TableColumn<AuditLogEntry>[] = [
    { id: 'created', header: t('column.when'), cell: ({ createdAt }) =>
      <time dateTime={createdAt}>{formatInZone(createdAt, 'UTC', { showZone: true })}</time> },
    { id: 'action', header: t('column.action'), cell: (entry) => <span className={styles.action}>{actionLabel(entry.action)}</span> },
    { id: 'actor', header: t('column.by'), cell: (entry) => <Named name={entry.actorName} sub={entry.actorEmail} id={entry.actorId} /> },
    { id: 'target', header: t('column.target'), cell: (entry) => <Named name={entry.targetLabel} sub={typeLabel(entry.targetType)} id={entry.targetId} /> },
    { id: 'details', header: t('column.change'), cell: (entry) => <Details details={entry.details} /> },
  ];

  return <div className={styles.page}>
    <Breadcrumbs items={[{ label: tx('admin'), href: '/admin' }, { label: t('title') }]} />
    <PageHeader title={t('title')} description={t('description')} />
    <Card>
      <DataTable caption={t('caption')} columns={columns} rows={list.items} rowKey={(entry) => entry.id}
        isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()}
        emptyTitle={t('empty')} />
      {!list.error && list.data && list.data.total > 0 && <Pagination {...list.data} onPageChange={list.setPage} />}
    </Card>
  </div>;
}
