import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { Alert } from '@/components/Alert';
import { Card } from '@/components/Card';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { formatMoney } from '@/lib/formatMoney';
import type { BudgetSummary } from '../api';
import { SUMMARY_LABELS } from '../budget';
import { formatCalendarDate } from '../format';

/** ITN-14: the totals by category and by day. The backend works them out, one block per currency, platform currency first. */
export function BudgetTotals({ summary, onRetry }: { summary: BudgetSummary; onRetry: () => void }) {
  const p = usePhrase();
  const t = useTranslations('budgetTotals');
  if (summary.totals.length === 0) {
    return <EmptyState title={t('noCostsYet')} description={t('addABudgetEntryOrA')} />;
  }
  // ITN-18: with every cost already in that currency nothing was converted, and `rateDate` would only be today.
  const converted = summary.totals.some((total) => total.currency !== summary.convertedTotal?.currency) ? summary.convertedTotal : undefined;
  return (
    <>
      <p className="field-hint">
        {t('totalsIncludeActivityCostsAndBookings', { value: summary.totals.length > 1 ? ` ${t('amountsInDifferentCurrenciesAreTotalled')}` : '' })}
      </p>
      {summary.convertedUnavailable ? (
        <div className="budget-block">
          <Alert variant="warning" hint={t('theTotalsBelowAreInThe')} onRetry={onRetry}>
            {summary.convertedUnavailableReason ?? t('aConvertedTotalIsNotAvailable')}
          </Alert>
        </div>
      ) : null}
      {converted ? (
        <section className="budget-block" aria-label={t('convertedTotal')}>
          <Card title={t('convertedTotalInCurrency', { currency: converted.currency })}>
            <p className="budget-total">{t('totalAmount', { amount: formatMoney(converted.totalCents, converted.currency) })}</p>
            <p className="field-hint">{t('exchangeRateDateDate', { date: formatCalendarDate(converted.rateDate) })}</p>
          </Card>
        </section>
      ) : null}
      {summary.totals.map(({ currency, totalCents, byCategory, byDay }) => (
        <section key={currency} className="budget-block" aria-label={t('totalInCurrency', { currency })}>
          <Card title={t('totalInCurrency', { currency })}>
            <p className="budget-total">{t('totalAmount', { amount: formatMoney(totalCents, currency) })}</p>
            <DataTable
              caption={t('currencyByCategory', { currency })}
              rows={byCategory}
              rowKey={(row) => row.category}
              columns={[
                { id: 'category', header: t('category'), cell: (row) => p(SUMMARY_LABELS[row.category]) },
                { id: 'total', header: t('total'), cell: (row) => <span className="nowrap">{formatMoney(row.totalCents, currency)}</span> },
              ]}
            />
            <DataTable
              caption={t('currencyByDay', { currency })}
              rows={byDay}
              rowKey={(row) => row.dayId}
              columns={[
                { id: 'day', header: t('day'), cell: (row) => t('dayDaynumberDate', { dayNumber: row.dayNumber, date: formatCalendarDate(row.date) }) },
                { id: 'total', header: t('total'), cell: (row) => <span className="nowrap">{formatMoney(row.totalCents, currency)}</span> },
              ]}
            />
          </Card>
        </section>
      ))}
    </>
  );
}
