'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ResponseOf } from '@/api/types';
import { useApi } from '@/api/useApi';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { PageHeader } from '@/components/PageHeader';
import { TextField } from '@/components/TextField';
import { formatMoney } from '@/lib/formatMoney';
import { bookingDateErrors } from '../bookings/bookingDates';
import styles from './analytics.module.css';

type Report = ResponseOf<'/api/admin/analytics'>;
type ProviderRow = Report['providers'][number];
export interface Period {
  dateFrom: string;
  dateTo: string;
}

const typeLabels: Record<ProviderRow['type'], string> = { FLIGHT: 'Airline', HOTEL: 'Hotel' };
const providerKey = (row: ProviderRow) => `${row.type}:${row.providerId}`;
const providerName = (row: ProviderRow) => row.providerName ?? 'Unknown provider';

/** The backend counts bookings by UTC creation date, so the default period is this UTC month up to today. */
export function defaultPeriod(now: Date = new Date()): Period {
  const today = now.toISOString().slice(0, 10);
  return { dateFrom: `${today.slice(0, 8)}01`, dateTo: today };
}

const columns: TableColumn<ProviderRow>[] = [
  { id: 'provider', header: 'Provider', cell: (row) => <strong>{providerName(row)}</strong> },
  { id: 'type', header: 'Type', cell: (row) => typeLabels[row.type] },
  { id: 'bookings', header: 'Bookings', cell: (row) => row.bookingCount },
  { id: 'confirmed', header: 'Confirmed or completed', cell: (row) => row.confirmedBookingCount },
  {
    id: 'revenue',
    header: 'Net revenue',
    cell: (row) =>
      row.revenueByCurrency.length === 0 ? (
        '—'
      ) : (
        <ul className={styles.revenue}>
          {row.revenueByCurrency.map(({ currency, revenueCents }) => (
            <li key={currency}>{formatMoney(revenueCents, currency)}</li>
          ))}
        </ul>
      ),
  },
];

/**
 * BON-01: bookings and net revenue per provider over a period. The period goes to GET /admin/analytics
 * (inclusive UTC creation dates); the backend returns every provider, so the provider filter narrows the
 * table here. Revenue is per currency because providers can sell in several; amounts use formatMoney.
 */
export function AnalyticsClient({ initialPeriod }: { initialPeriod?: Period }) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('analyticsClient');
  const [period, setPeriod] = useState<Period>(() => initialPeriod ?? defaultPeriod());
  const [provider, setProvider] = useState('');

  const errors = bookingDateErrors(period);
  if (!period.dateFrom) errors.dateFrom = t('enterAStartDate');
  if (!period.dateTo) errors.dateTo = t('enterAnEndDate');
  const valid = !errors.dateFrom && !errors.dateTo;
  const key = valid ? `/api/admin/analytics?${new URLSearchParams({ ...period })}` : null;
  const { data, error, isLoading, mutate } = useApi<Report>(key, { keepPreviousData: true });
  const serverErrors = error?.statusCode === 400 ? toFriendlyError(error).fieldErrors : {};

  const providers = data?.providers ?? [];
  const rows = provider ? providers.filter((row) => providerKey(row) === provider) : providers;
  const summary = data?.summary;

  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: t('admin'), href: '/admin' }, { label: t('analytics') }]} />
      <PageHeader
        title={t('analytics')}
        description={t('bookingsAndNetRevenuePerProvider')}
      />
      <Card>
        <div className={styles.filters} role="group" aria-label={t('analyticsFilters')}>
          <TextField
            label={t('from')}
            type="date"
            value={period.dateFrom}
            error={errors.dateFrom ?? serverErrors.dateFrom}
            onChange={(event) => setPeriod({ ...period, dateFrom: event.target.value })}
          />
          <TextField
            label={t('to')}
            type="date"
            value={period.dateTo}
            error={errors.dateTo ?? serverErrors.dateTo}
            onChange={(event) => setPeriod({ ...period, dateTo: event.target.value })}
          />
          <div className="field">
            <label className="field-label" htmlFor="analytics-provider">
              {t('provider')}
            </label>
            <select id="analytics-provider" className="field-input" value={provider} onChange={(event) => setProvider(event.target.value)}>
              <option value="">{t('allProviders')}</option>
              {providers.map((row) => (
                <option key={providerKey(row)} value={providerKey(row)}>
                  {`${providerName(row)} (${p(typeLabels[row.type])})`}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {summary && !error ? (
        <ul className={styles.totals} aria-label={t('periodTotals')}>
          <li className={styles.total}>
            <span className="field-hint">{t('totalBookings')}</span>
            <strong>{summary.totalBookings}</strong>
          </li>
          <li className={styles.total}>
            <span className="field-hint">{t('flightBookings')}</span>
            <strong>{summary.flightBookings}</strong>
          </li>
          <li className={styles.total}>
            <span className="field-hint">{t('hotelBookings')}</span>
            <strong>{summary.hotelBookings}</strong>
          </li>
          <li className={styles.total}>
            <span className="field-hint">{t('confirmedOrCompleted')}</span>
            <strong>{summary.confirmedBookings}</strong>
          </li>
        </ul>
      ) : null}

      {valid ? (
        <DataTable
          caption={t('bookingsAndRevenueByProvider')}
          columns={columns}
          rows={rows}
          rowKey={providerKey}
          isLoading={isLoading && !data}
          error={error}
          onRetry={() => void mutate()}
          emptyTitle={provider ? t('noBookingsForThisProviderIn') : t('noBookingsInThisPeriod')}
        />
      ) : null}
    </div>
  );
}
