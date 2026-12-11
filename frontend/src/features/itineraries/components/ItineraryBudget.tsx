'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { useConfirm } from '@/components/ConfirmProvider';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/formatMoney';
import {
  addBudget,
  addTransportCost,
  budgetSummaryPath,
  deleteBudget,
  deleteTransportCost,
  itineraryPath,
  updateBudget,
  updateTransportCost,
  type BudgetEntry,
  type BudgetSummary,
  type Itinerary,
  type TransportCost,
} from '../api';
import { CATEGORY_LABELS, MODE_LABELS } from '../budget';
import { formatCalendarDate } from '../format';
import { useCityNames } from '../useCities';
import { BudgetEntryForm, TransportCostForm } from './BudgetForms';
import { BudgetTotals } from './BudgetTotals';
import { ItineraryNotFound, isMissing } from './ItineraryNotFound';
import { ItineraryTabs } from './ItineraryTabs';

type Kind = 'budget' | 'transport';
/** The one form on screen: adding (`entryId` null) or editing. One at a time, so there is one primary button. */
type OpenForm = { kind: Kind; entryId: string | null } | null;

const addButtonId = (kind: Kind) => `${kind}-add`;
const headingId = (kind: Kind) => `${kind}-heading`;
const editButtonId = (kind: Kind, entryId: string) => `${kind}-edit-${entryId}`;

/**
 * The budget tab of an itinerary (ITN-14, ITN-16): totals, daily budget entries and intercity transport costs.
 * Totals are never worked out here: every change re-reads the itinerary and its summary.
 */
export function ItineraryBudget({ id }: { id: string }) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('itineraryBudget');
  const confirm = useConfirm();
  const toast = useToast();
  const { data, error, isLoading, mutate } = useApi<Itinerary>(itineraryPath(id));
  const { data: summary, error: summaryError, mutate: reloadSummary } = useApi<BudgetSummary>(data ? budgetSummaryPath(id) : null);
  const cityName = useCityNames();
  const [open, setOpen] = useState<OpenForm>(null);
  // While a form is saving, nothing may replace or close it: its answer belongs to that form.
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const returnFocusRef = useRef<string | null>(null);

  // The form or row that had the keyboard is gone: hand it to the button that stands for it.
  useEffect(() => {
    if (!returnFocusRef.current) return;
    const target = document.getElementById(returnFocusRef.current);
    if (!target) return;
    target.focus();
    returnFocusRef.current = null;
  });

  if (error && isMissing(error)) return <ItineraryNotFound />;
  if (!data) {
    if (isLoading) {
      return (
        <>
          <Spinner label={t('loadingBudget')} />
          <Skeleton lines={5} />
        </>
      );
    }
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  const refresh = () => Promise.all([mutate(), reloadSummary()]);

  const dayById = new Map(data.days.map((day) => [day.id, day]));
  const dayLabel = (dayId: string) => {
    const day = dayById.get(dayId);
    return day ? t('dayDaynumberDate', { dayNumber: day.dayNumber, date: formatCalendarDate(day.date) }) : '—';
  };
  const dayOptions = [...data.days]
    .sort((a, b) => a.dayNumber - b.dayNumber)
    .map((day) => ({ id: day.id, label: `${p(dayLabel(day.id))} · ${cityName(day.cityId)}`, cityId: day.cityId }));
  const byDay = <T extends { dayId: string }>(rows: T[]) => [...rows].sort((a, b) => (dayById.get(a.dayId)?.dayNumber ?? 0) - (dayById.get(b.dayId)?.dayNumber ?? 0));
  const defaultCurrency = summary?.platformCurrency ?? '';

  function openForm(kind: Kind, entryId: string | null) {
    returnFocusRef.current = null;
    setOpen({ kind, entryId });
  }

  function cancelForm(kind: Kind, entryId: string | null) {
    if (!savingRef.current) closeForm(kind, entryId);
  }

  function closeForm(kind: Kind, entryId: string | null) {
    returnFocusRef.current = entryId ? editButtonId(kind, entryId) : addButtonId(kind);
    setOpen(null);
  }

  function report(failure: unknown) {
    const { message, hint } = toFriendlyError(failure);
    toast.error(`${message} ${hint}`);
  }

  /** Saves from the open form. A 404 means the entry or day went away meanwhile: say so and show what is there now. */
  async function save(kind: Kind, entryId: string | null, request: () => Promise<unknown>, done: string) {
    savingRef.current = true;
    setSaving(true);
    try {
      try {
        await request();
      } catch (failure) {
        if (!(failure instanceof ApiError)) throw failure;
        // A transport cost on a deleted day is a 400 on `dayId`: re-read, so the dead day leaves the list.
        if (failure.details.some((detail) => detail.field === 'dayId')) await refresh();
        if (failure.statusCode !== 404) throw failure;
        report(failure);
        await refresh();
        closeForm(kind, null);
        return;
      }
      await refresh();
      closeForm(kind, entryId);
      toast.success(done);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  async function remove(kind: Kind, entryId: string, message: string, request: () => Promise<void>, done: string) {
    const closesForm = open?.kind === kind && open.entryId === entryId;
    // The deleted row takes its buttons with it. The section's add button is hidden while its add form is open.
    const afterRemoval = open?.kind === kind && open.entryId === null ? headingId(kind) : addButtonId(kind);
    try {
      const deleted = await confirm({
        title: kind === 'budget' ? t('deleteThisBudgetEntry') : t('deleteThisTransportCost'),
        message,
        confirmLabel: t('deleteEntry'),
        cancelLabel: t('keepEntry'),
        destructive: true,
        onConfirm: request,
      });
      if (!deleted) return;
      if (closesForm) setOpen(null);
      returnFocusRef.current = afterRemoval;
      toast.success(done);
    } catch (failure) {
      report(failure);
      if (failure instanceof ApiError && failure.statusCode === 404) returnFocusRef.current = afterRemoval;
    }
    await refresh();
  }

  const budgetName = (entry: BudgetEntry) => t('categoryLabelsDayDaynumberAmount', { CATEGORY_LABELS: p(CATEGORY_LABELS[entry.category]), dayNumber: dayById.get(entry.dayId)?.dayNumber ?? '—', amount: formatMoney(entry.amountCents, entry.currency) });
  const route = (entry: TransportCost) => t('fromcityidToTocityid', { fromCityId: cityName(entry.fromCityId), toCityId: cityName(entry.toCityId) });
  const transportName = (entry: TransportCost) =>
    t('modeLabelsDayDaynumberEntryAmount', { MODE_LABELS: p(MODE_LABELS[entry.mode]), dayNumber: dayById.get(entry.dayId)?.dayNumber ?? '—', entry: route(entry), amount: formatMoney(entry.amountCents, entry.currency) });

  const editedBudget = open?.kind === 'budget' ? data.budgets.find((entry) => entry.id === open.entryId) : undefined;
  const editedTransport = open?.kind === 'transport' ? data.transportCosts.find((entry) => entry.id === open.entryId) : undefined;
  // An edit whose entry has disappeared must not turn into an "add" form.
  const showBudgetForm = open?.kind === 'budget' && (open.entryId === null || editedBudget !== undefined);
  const showTransportForm = open?.kind === 'transport' && (open.entryId === null || editedTransport !== undefined);

  const rowButtons = (kind: Kind, noun: string, entryId: string, name: string, onDelete: () => void) => (
    <div className="row-actions">
      <button type="button" id={editButtonId(kind, entryId)} className="btn btn-sm" aria-label={t('editNounName', { noun: p(noun), name })} disabled={saving} onClick={() => openForm(kind, entryId)}>
        {t('edit')}
      </button>
      <button type="button" className="btn btn-sm btn-quiet-danger" aria-label={t('deleteNounName', { noun: p(noun), name })} disabled={saving} onClick={onDelete}>
        {t('delete')}
      </button>
    </div>
  );

  return (
    <>
      <Breadcrumbs
        items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: data.title, href: `/itineraries/${data.id}` }, { label: t('budget') }]}
      />
      <PageHeader title={data.title} description={t('whatThisTripIsPlannedTo')} />
      <ItineraryTabs id={data.id} current="budget" />

      {error ? (
        <Alert variant="error" hint={toFriendlyError(error).hint} onRetry={() => void refresh()}>
          {t('thisPageCouldNotBeRefreshed')}
        </Alert>
      ) : null}

      {data.days.length === 0 ? (
        <EmptyState title={t('addADayFirst')} description={t('everyCostBelongsToADay')} action={{ label: t('goToDays'), href: `/itineraries/${data.id}` }} />
      ) : (
        <>
          {summaryError ? (
            <Alert variant="error" hint={toFriendlyError(summaryError).hint} onRetry={() => void reloadSummary()}>
              {summary ? t('budgetTotalsCouldNotBeRefreshed') : t('budgetTotalsCouldNotBeLoaded')}
            </Alert>
          ) : null}
          <div className="budget-block">{summary ? <BudgetTotals summary={summary} onRetry={() => void reloadSummary()} /> : summaryError ? null : <Spinner label={t('loadingTotals')} />}</div>

          <section className="budget-block" aria-label={t('budgetEntries')}>
            <h2 id={headingId('budget')} tabIndex={-1}>
              {t('budgetEntries')}
            </h2>
            {showBudgetForm ? (
              <BudgetEntryForm
                key={open.entryId ?? 'new'}
                entry={editedBudget}
                days={dayOptions}
                defaultCurrency={defaultCurrency}
                onCancel={() => cancelForm('budget', open.entryId)}
                onSave={({ dayId, ...changes }) =>
                  editedBudget
                    ? save('budget', editedBudget.id, () => updateBudget(editedBudget.id, changes), t('budgetEntrySaved'))
                    : save('budget', null, () => addBudget(id, dayId, changes), t('budgetEntryAdded'))
                }
              />
            ) : null}
            {showBudgetForm && !editedBudget ? null : (
              <p>
                <button type="button" id={addButtonId('budget')} className="btn" disabled={saving} onClick={() => openForm('budget', null)}>
                  {t('addBudgetEntry')}
                </button>
              </p>
            )}
            <DataTable
              caption={t('dailyBudgetEntries')}
              emptyTitle={t('noBudgetEntriesYet')}
              rows={byDay(data.budgets)}
              rowKey={(entry) => entry.id}
              columns={[
                { id: 'day', header: t('day'), cell: (entry) => p(dayLabel(entry.dayId)) },
                { id: 'category', header: t('category'), cell: (entry) => p(CATEGORY_LABELS[entry.category]) },
                { id: 'amount', header: t('amount'), cell: (entry) => <span className="nowrap">{formatMoney(entry.amountCents, entry.currency)}</span> },
                {
                  id: 'actions',
                  header: t('actions'),
                  cell: (entry) =>
                    rowButtons('budget', t('budgetEntry'), entry.id, budgetName(entry), () =>
                      void remove('budget', entry.id, t('entryWillBeRemovedFromThe', { entry: budgetName(entry) }), () => deleteBudget(entry.id), t('budgetEntryDeleted')),
                    ),
                },
              ]}
            />
          </section>

          <section className="budget-block" aria-label={t('transportCosts')}>
            <h2 id={headingId('transport')} tabIndex={-1}>
              {t('transportCosts')}
            </h2>
            {showTransportForm ? (
              <TransportCostForm
                key={open.entryId ?? 'new'}
                entry={editedTransport}
                days={dayOptions}
                countryCodes={data.countryCodes}
                defaultCurrency={defaultCurrency}
                onCancel={() => cancelForm('transport', open.entryId)}
                onSave={(body) =>
                  editedTransport
                    ? save('transport', editedTransport.id, () => updateTransportCost(editedTransport.id, body), t('transportCostSaved'))
                    : save('transport', null, () => addTransportCost(id, body), t('transportCostAdded'))
                }
              />
            ) : null}
            {showTransportForm && !editedTransport ? null : (
              <p>
                <button type="button" id={addButtonId('transport')} className="btn" disabled={saving} onClick={() => openForm('transport', null)}>
                  {t('addTransportCost')}
                </button>
              </p>
            )}
            <DataTable
              caption={t('intercityTransport')}
              emptyTitle={t('noTransportCostsYet')}
              rows={byDay(data.transportCosts)}
              rowKey={(entry) => entry.id}
              columns={[
                { id: 'day', header: t('day'), cell: (entry) => p(dayLabel(entry.dayId)) },
                { id: 'mode', header: t('mode'), cell: (entry) => p(MODE_LABELS[entry.mode]) },
                { id: 'route', header: t('route'), cell: (entry) => route(entry) },
                { id: 'amount', header: t('amount'), cell: (entry) => <span className="nowrap">{formatMoney(entry.amountCents, entry.currency)}</span> },
                {
                  id: 'actions',
                  header: t('actions'),
                  cell: (entry) =>
                    rowButtons('transport', t('transportCost'), entry.id, transportName(entry), () =>
                      void remove('transport', entry.id, t('entryWillBeRemovedFromThe', { entry: transportName(entry) }), () => deleteTransportCost(entry.id), t('transportCostDeleted')),
                    ),
                },
              ]}
            />
          </section>
        </>
      )}
    </>
  );
}
