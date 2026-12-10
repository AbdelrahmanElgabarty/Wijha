'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { adminReportsPath, resolveReport, type AdminReport, type ReportResolution } from '@/api/admin';
import { usePaginated } from '@/api/usePaginated';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { useConfirm } from '@/components/ConfirmProvider';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError } from '@/lib/apiError';
import { formatInZone } from '@/lib/formatInZone';
import styles from './reports.module.css';

const types = {
  POST: 'Post', COMMENT: 'Comment', REVIEW: 'Review', ITINERARY: 'Itinerary',
} satisfies Record<AdminReport['targetType'], string>;

const actions = {
  DISMISS: {
    label: 'Dismiss', confirmLabel: 'Dismiss report', done: 'Report dismissed.', destructive: false,
    message: 'The report will be closed and the content stays visible.',
  },
  HIDE: {
    label: 'Hide', confirmLabel: 'Hide content', done: 'Content hidden.', destructive: false,
    message: 'The content will be visible only to its author and administrators.',
  },
  DELETE: {
    label: 'Delete', confirmLabel: 'Delete content', done: 'Content deleted.', destructive: true,
    message: 'The content will be permanently deleted. This cannot be undone.',
  },
} satisfies Record<ReportResolution, object>;

export function ReportsClient() {
  const { user, loading } = useAuth();
  return !loading && user?.role === 'ADMIN' && user.status === 'ACTIVE' && !user.mustChangePassword
    ? <ReportList key={user.id} /> : null;
}

function ReportList() {
  const list = usePaginated<AdminReport>(adminReportsPath);
  const { mutate } = useSWRConfig();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Resolving a report shifts every later page, so drop all of them, not only the one on screen.
  function refresh() {
    return mutate((key) => typeof key === 'string' && key.startsWith(adminReportsPath + '?'),
      undefined, { revalidate: true, throwOnError: false });
  }

  async function resolve(report: AdminReport, resolution: ReportResolution) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const { label, confirmLabel, done, destructive, message } = actions[resolution];
    let request: Promise<void> | undefined;

    async function apply() {
      if (!mounted.current) return;
      try {
        await resolveReport(report.id, resolution);
        await refresh();
        if (mounted.current) toast.success(done);
      } catch (error) {
        const failure = toFriendlyError(error);
        await refresh();
        if (mounted.current) toast.error(!failure.status || failure.status >= 500
          ? 'The report may or may not have been resolved. Check the refreshed list before trying again.'
          : failure.message);
      }
    }

    try {
      await confirm({
        title: `${label} this ${types[report.targetType].toLowerCase()} report?`,
        message,
        confirmLabel,
        destructive,
        onConfirm: () => (request ??= apply()),
      });
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const columns: TableColumn<AdminReport>[] = [
    { id: 'created', header: 'Reported', cell: ({ createdAt }) =>
      <time dateTime={createdAt}>{formatInZone(createdAt, 'UTC', { showZone: true })}</time> },
    { id: 'type', header: 'Type', cell: (report) => types[report.targetType] },
    { id: 'reason', header: 'Reason', cell: (report) => report.reason },
    { id: 'target', header: 'Content ID', cell: (report) => report.targetId },
    { id: 'reporter', header: 'Reporter ID', cell: (report) => report.reporterId },
    { id: 'actions', header: 'Actions', cell: (report) => <div className={styles.actions}>
      {(Object.keys(actions) as ReportResolution[]).map((resolution) => <button key={resolution} type="button"
        className={actions[resolution].destructive ? 'btn btn-danger' : 'btn'}
        aria-label={`${actions[resolution].label} report on ${types[report.targetType].toLowerCase()} ${report.targetId}`}
        disabled={busy || list.isValidating}
        onClick={() => void resolve(report, resolution)}>{actions[resolution].label}</button>)}
    </div> },
  ];

  return <div className={styles.page}>
    <Breadcrumbs items={[{ label: 'Admin', href: '/admin' }, { label: 'Reports' }]} />
    <PageHeader title="Reports" description="Review open reports, newest first, and dismiss them or hide or delete the content." />
    <Card>
      <DataTable caption="Open reports" columns={columns} rows={list.items} rowKey={(report) => report.id}
        isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()}
        emptyTitle="No open reports" />
      {!list.error && list.data && list.data.total > 0 && <Pagination {...list.data} onPageChange={list.setPage} />}
    </Card>
  </div>;
}
