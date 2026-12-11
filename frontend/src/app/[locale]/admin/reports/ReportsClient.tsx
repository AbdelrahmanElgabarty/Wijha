'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useLayoutEffect, useRef, useState } from 'react';
import { useSWRConfig } from 'swr';
import { adminReportsPath, resolveReport, type AdminReport, type ReportResolution } from '@/api/admin';
import { usePaginated } from '@/api/usePaginated';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { useConfirm } from '@/components/ConfirmProvider';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/ToastProvider';
import { toFriendlyError } from '@/lib/apiError';
import { formatInZone } from '@/lib/formatInZone';
import styles from './reports.module.css';

type ContentType = AdminReport['targetType'];
type State = 'OPEN' | 'RESOLVED';

const TYPES: ContentType[] = ['POST', 'COMMENT', 'REVIEW', 'ITINERARY'];
const RESOLUTIONS = ['DISMISS', 'HIDE', 'DELETE'] as const satisfies readonly ReportResolution[];
const ACTION_KEY = { DISMISS: 'dismiss', HIDE: 'hide', DELETE: 'delete' } as const;

/** Where the reported content is shown: the post (also for a comment), the hotel page (a review), the itinerary. */
function pageHref(type: ContentType, pageId: string): string {
  if (type === 'REVIEW') return `/hotels/${encodeURIComponent(pageId)}`;
  if (type === 'ITINERARY') return `/explore/${encodeURIComponent(pageId)}`;
  return `/blog/${encodeURIComponent(pageId)}`;
}

export function ReportsClient() {
  const { user, loading } = useAuth();
  return !loading && user?.role === 'ADMIN' && user.status === 'ACTIVE' && !user.mustChangePassword
    ? <ReportList key={user.id} /> : null;
}

/**
 * GEN-10, final test B1: open (or resolved) reports as cards that show the reported content itself (title or text,
 * author, rating, hidden or deleted), who reported it and why, and how many open reports it has, with the three
 * resolutions as clearly named buttons. Filters: open or resolved, and the content type.
 */
function ReportList() {
  const tx = useTranslations('reportsClient');
  const t = useTranslations('adminReports');
  const [state, setState] = useState<State>('OPEN');
  const [type, setType] = useState<ContentType | ''>('');
  const list = usePaginated<AdminReport>(adminReportsPath, { state, ...(type ? { targetType: type } : {}) });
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

  // Resolving a report shifts every later page and moves it to Resolved, so drop every cached reports page.
  function refresh() {
    return mutate((key) => typeof key === 'string' && key.startsWith(adminReportsPath + '?'),
      undefined, { revalidate: true, throwOnError: false });
  }

  async function resolve(report: AdminReport, resolution: ReportResolution) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const key = ACTION_KEY[resolution];
    let request: Promise<void> | undefined;

    async function apply() {
      if (!mounted.current) return;
      try {
        await resolveReport(report.id, resolution);
        await refresh();
        if (mounted.current) toast.success(t(`${key}.done`));
      } catch (error) {
        const failure = toFriendlyError(error);
        await refresh();
        if (mounted.current) toast.error(!failure.status || failure.status >= 500 ? t('uncertain') : failure.message);
      }
    }

    try {
      await confirm({
        title: t(`${key}.title`),
        message: t(`${key}.message`),
        confirmLabel: t(`${key}.label`),
        destructive: resolution === 'DELETE',
        onConfirm: () => (request ??= apply()),
      });
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: tx('admin'), href: '/admin' }, { label: t('title') }]} />
      <PageHeader title={t('title')} description={t('description')} />

      <div className={styles.filters} role="group" aria-label={t('filtersLabel')}>
        <div className={styles.tabs} role="group" aria-label={t('stateLabel')}>
          {(['OPEN', 'RESOLVED'] as const).map((value) => (
            <button key={value} type="button" className={state === value ? 'btn btn-primary' : 'btn'}
              aria-pressed={state === value} onClick={() => setState(value)}>
              {t(`state.${value}`)}
            </button>
          ))}
        </div>
        <label className={styles.typeFilter}>
          <span className="field-label">{t('typeLabel')}</span>
          <select className="field-input" value={type} onChange={(event) => setType(event.target.value as ContentType | '')}>
            <option value="">{t('allTypes')}</option>
            {TYPES.map((value) => <option key={value} value={value}>{t(`type.${value}`)}</option>)}
          </select>
        </label>
      </div>

      {list.error ? (
        <Alert variant="error" hint={toFriendlyError(list.error).hint} onRetry={() => void list.revalidate()}>
          {t('loadFailed')}
        </Alert>
      ) : list.isLoading && list.items.length === 0 ? (
        <Skeleton lines={6} />
      ) : list.items.length === 0 ? (
        <EmptyState title={t(`empty.${state}`)} description={t('emptyHint')} />
      ) : (
        <ul className={styles.list} aria-label={t('listLabel')} aria-busy={list.isValidating || undefined}>
          {list.items.map((report) => (
            <ReportCard key={report.id} report={report} disabled={busy || list.isValidating}
              onResolve={(resolution) => void resolve(report, resolution)} />
          ))}
        </ul>
      )}
      {!list.error && list.data && list.data.total > 0 ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </div>
  );
}

function ReportCard({ report, disabled, onResolve }: {
  report: AdminReport;
  disabled: boolean;
  onResolve: (resolution: ReportResolution) => void;
}) {
  const t = useTranslations('adminReports');
  const target = report.target;
  const open = report.status === 'OPEN';
  const typeName = t(`type.${report.targetType}`);
  // A hidden post or itinerary has no public page to open; a hidden comment or review still sits on a public page.
  const linkable = target?.exists && target.pageId
    && !(target.isHidden && (report.targetType === 'POST' || report.targetType === 'ITINERARY'));

  return (
    <li className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="status-badge status-badge-info">{typeName}</span>
        {!open ? (
          <span className={`status-badge ${report.status === 'DISMISSED' ? '' : 'status-badge-warning'}`}>
            {t(`status.${report.status as 'DISMISSED' | 'HIDDEN' | 'DELETED'}`)}
          </span>
        ) : null}
        {open && (report.openReportsOnTarget ?? 0) > 1 ? (
          <span className="status-badge status-badge-error">{t('openReports')}: {report.openReportsOnTarget}</span>
        ) : null}
        <span className={styles.meta}>
          {t('reported')} <time dateTime={report.createdAt}>{formatInZone(report.createdAt, 'UTC', { showZone: true })}</time>
          {' · '}{t('reportedBy')} {report.reporterName ?? t('unknownUser')}
          {report.resolvedAt ? (
            <>{' · '}{t('resolved')} <time dateTime={report.resolvedAt}>{formatInZone(report.resolvedAt, 'UTC', { showZone: true })}</time></>
          ) : null}
        </span>
      </div>

      <p className={styles.reason}><strong>{t('reason')}:</strong> {report.reason}</p>

      <section className={styles.content} aria-label={t('content')}>
        {!target || !target.exists ? (
          <p className={styles.gone}>{t('deleted')}</p>
        ) : (
          <>
            {target.title ? (
              <p className={styles.contentTitle}>
                {report.targetType === 'COMMENT' ? `${t('onPost')}: ` : report.targetType === 'REVIEW' ? `${t('reviewOf')}: ` : ''}
                <strong>{target.title}</strong>
                {target.isHidden ? <> <span className="status-badge status-badge-error">{t('hidden')}</span></> : null}
              </p>
            ) : target.isHidden ? <span className="status-badge status-badge-error">{t('hidden')}</span> : null}
            {target.rating !== null ? <p>{t('rating')}: {target.rating}</p> : null}
            {report.targetType !== 'ITINERARY' ? (
              <blockquote className={styles.excerpt}>{target.excerpt ?? t('noText')}</blockquote>
            ) : null}
            <p className={styles.meta}>
              {target.authorName ? <>{t('writtenBy')} {target.authorName}</> : null}
              {linkable ? (
                <>{target.authorName ? ' · ' : ''}<Link href={pageHref(report.targetType, target.pageId!)} target="_blank" rel="noopener">
                  {t(`open.${report.targetType}`)}
                </Link></>
              ) : null}
            </p>
          </>
        )}
      </section>

      {open ? (
        <div className={styles.actions} role="group" aria-label={`${t('actionsLabel')}: ${typeName}`}>
          {RESOLUTIONS.map((resolution) => (
            <button key={resolution} type="button"
              className={resolution === 'DELETE' ? 'btn btn-danger' : resolution === 'HIDE' ? 'btn btn-primary' : 'btn'}
              disabled={disabled || (resolution === 'HIDE' && target?.isHidden === true)}
              onClick={() => onResolve(resolution)}>
              {t(`${ACTION_KEY[resolution]}.label`)}
            </button>
          ))}
        </div>
      ) : null}
    </li>
  );
}
