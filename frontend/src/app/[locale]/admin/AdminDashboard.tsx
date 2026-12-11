import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/Alert';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import type { Overview } from './dashboardData';
import styles from './admin.module.css';

const statistics = [
  { key: 'accounts', label: 'Total accounts' },
  { key: 'airlines', label: 'Airlines' },
  { key: 'hotels', label: 'Hotels' },
] as const;
const format = new Intl.NumberFormat('en-US');

export function AdminDashboard({ name, totals, pending, retry }: {
  name: string;
  totals: Overview;
  pending?: boolean;
  retry: () => void;
}) {
  const t = useTranslations('adminDashboard');
  const p = usePhrase();
  const unavailable = Object.values(totals).includes('unavailable');
  const empty = Object.values(totals).every((value) => value === 0);

  return (
    <div className={styles.dashboard}>
      <PageHeader title={t('adminDashboard')} description={t('welcomeName', { name })} />
      <section aria-labelledby="admin-overview-title" aria-busy={pending || undefined}>
        <h2 id="admin-overview-title" className={styles.overviewHeading}>{t('platformOverview')}</h2>
        <div className={styles.statistics}>
          {statistics.map(({ key, label }) => {
            const value = totals[key];
            return (
              <Card key={key} title={p(label)} headingLevel={3}>
                {value === 'loading' ? <div role="status" aria-label={t('loadingLabel', { label: p(label.toLowerCase()) })}><Skeleton /></div>
                  : value === 'unavailable' ? <p className="field-hint">{t('unavailable')}</p>
                  : <p className={styles.total}>{format.format(value)}</p>}
              </Card>
            );
          })}
        </div>
      </section>
      {empty && <EmptyState title={t('noRecordsYet')} />}
      {unavailable && !pending && (
        <Alert variant="error" onRetry={retry}>{t('someDashboardTotalsCouldNotBe')}</Alert>
      )}
      {pending && <p className="field-hint" role="status">{t('refreshingDashboard')}</p>}
    </div>
  );
}
