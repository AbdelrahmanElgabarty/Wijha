'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { useConfirm } from '@/components/ConfirmProvider';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { formatMoney } from '@/lib/formatMoney';
import {
  addDay,
  budgetSummaryPath,
  deleteDay,
  itineraryPath,
  moveDay,
  updateDay,
  type BudgetSummary,
  type CityGroup,
  type Itinerary,
  type ItineraryDay,
} from '../api';
import type { ActivityFormValues } from '../activityForm';
import { dayDeletionMessage } from '../dayDeletionMessage';
import { formatCalendarDate, formatDayCount } from '../format';
import { ItineraryPdfButton } from '../pdf/ItineraryPdfButton';
import { useCityNames } from '../useCities';
import { useCountries } from '../useCountries';
import { ActivityList } from './ActivityList';
import { DayCard, editButtonId, moveButtonId } from './DayCard';
import { DayForm } from './DayForm';
import { ItineraryNotFound, isMissing } from './ItineraryNotFound';
import { ItineraryTabs } from './ItineraryTabs';
import { VisibilityBadge } from './VisibilityBadge';

export const MAX_DAYS = 60;
/** The add-day section: the button near the top brings it into view. */
const ADD_DAY_ID = 'add-day';

function groupLabel(group: CityGroup, city: string): string {
  return group.fromDayNumber === group.toDayNumber
    ? `${city}, day ${group.fromDayNumber}`
    : `${city}, days ${group.fromDayNumber} to ${group.toDayNumber}`;
}

function groupDates(group: CityGroup): string {
  const from = formatCalendarDate(group.startDate);
  return group.startDate === group.endDate ? from : `${from} to ${formatCalendarDate(group.endDate)}`;
}

interface MovedDay {
  dayId: string;
  direction: 'up' | 'down';
}

/**
 * The itinerary page (ITN-05, ITN-07, ITN-08, ITN-09). `initial` is what the server already loaded, so the
 * days are in the first HTML. Every change re-reads the itinerary: numbers, dates and city groups are
 * derived by the backend and are never worked out here.
 */
export function ItineraryEditor({ id, initial }: { id: string; initial?: Itinerary }) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('itineraryEditor');
  const confirm = useConfirm();
  const toast = useToast();
  const { data, error, isLoading, mutate } = useApi<Itinerary>(itineraryPath(id), { fallbackData: initial });
  // Only the currency name is needed here; the budget itself is on the budget tab.
  const { data: budget, error: budgetError, mutate: reloadBudget } = useApi<BudgetSummary>(data ? budgetSummaryPath(id) : null);
  const cityName = useCityNames();
  const { nameOf: countryName } = useCountries();
  const [editingId, setEditingId] = useState<string | null>(null);
  // Held here because a city group, and the form inside it, is rebuilt when its first day changes.
  const [draft, setDraft] = useState<{ cityId: string; notes: string } | null>(null);
  const closedEditorRef = useRef<string | null>(null);
  // One activity form is open at a time. Held here for the same reason as the day draft.
  const [activityForm, setActivityForm] = useState<{ dayId: string; activityId: string | null } | null>(null);
  const [activityDraft, setActivityDraft] = useState<ActivityFormValues | null>(null);
  const activityReturnFocusRef = useRef<string | null>(null);
  const [moving, setMoving] = useState(false);
  const movedRef = useRef<MovedDay | null>(null);

  // A moved day can land in another city group, which rebuilds its card. Put the keyboard back on it.
  useEffect(() => {
    const moved = movedRef.current;
    if (!moved || moving) return;
    const same = document.getElementById(moveButtonId(moved.dayId, moved.direction)) as HTMLButtonElement | null;
    const other = document.getElementById(moveButtonId(moved.dayId, moved.direction === 'up' ? 'down' : 'up'));
    (same && !same.disabled ? same : other)?.focus();
    movedRef.current = null;
  }, [moving, data]);

  // The editor that had the keyboard is gone: hand it back to the button that opened it.
  useEffect(() => {
    if (editingId !== null || !closedEditorRef.current) return;
    document.getElementById(editButtonId(closedEditorRef.current))?.focus();
    closedEditorRef.current = null;
  }, [editingId]);

  useEffect(() => {
    if (activityForm !== null || !activityReturnFocusRef.current) return;
    document.getElementById(activityReturnFocusRef.current)?.focus();
    activityReturnFocusRef.current = null;
  }, [activityForm]);

  function openActivityForm(dayId: string, activityId: string | null) {
    setActivityDraft(null);
    setActivityForm({ dayId, activityId });
  }

  function closeActivityForm(focusId: string) {
    activityReturnFocusRef.current = focusId;
    setActivityDraft(null);
    setActivityForm(null);
  }

  function openEditor(dayId: string) {
    setDraft(null);
    setEditingId(dayId);
  }

  function closeEditor(dayId: string) {
    closedEditorRef.current = dayId;
    setDraft(null);
    setEditingId(null);
  }

  // Even with a copy on screen: a 404 means it was deleted (or is no longer yours) since that copy was loaded.
  if (error && isMissing(error)) return <ItineraryNotFound />;
  if (!data) {
    if (isLoading) {
      return (
        <>
          <Spinner label={t('loadingItinerary')} />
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

  function report(failure: unknown) {
    const { message, hint } = toFriendlyError(failure);
    toast.error(`${message} ${hint}`);
  }

  async function move(day: ItineraryDay, direction: 'up' | 'down') {
    const position = day.dayNumber + (direction === 'up' ? -1 : 1);
    setMoving(true);
    try {
      await mutate(await moveDay(id, day.id, position), { revalidate: false });
      movedRef.current = { dayId: day.id, direction };
      toast.success(t('movedToDayPosition', { position }));
    } catch (failure) {
      report(failure);
      await mutate();
    } finally {
      setMoving(false);
    }
  }

  async function remove(day: ItineraryDay, itinerary: Itinerary) {
    try {
      const deleted = await confirm({
        title: t('deleteDayDaynumber', { dayNumber: day.dayNumber }),
        message: dayDeletionMessage(day, itinerary),
        confirmLabel: t('deleteDay'),
        cancelLabel: t('keepDay'),
        destructive: true,
        onConfirm: () => deleteDay(id, day.id),
      });
      if (!deleted) return;
      toast.success(t('dayDeleted'));
    } catch (failure) {
      report(failure);
    }
    await mutate();
  }

  const dayCount = data.days.length;
  const addDayForm = (
    <DayForm
      countryCodes={data.countryCodes}
      label={t('addADay')}
      submitLabel={t('addDay')}
      onSave={async (body) => {
        await addDay(id, body);
        await mutate();
        toast.success(t('dayAdded'));
      }}
    />
  );

  /** The "Add a day" button near the top: bring the form at the end into view and put the cursor in its city field. */
  function goToAddDay() {
    const section = document.getElementById(ADD_DAY_ID);
    section?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    section?.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
  }

  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: data.title }]} />
      <PageHeader
        title={data.title}
        description={t('valueStartsDateDaycount', { value: data.countryCodes.map(countryName).join(', '), date: formatCalendarDate(data.startDate), dayCount: p(formatDayCount(dayCount)) })}
        action={
          <div className="row-actions">
            <ItineraryPdfButton id={data.id} />
            <Link className="btn" href={`/itineraries/${data.id}/edit`}>
              {t('editDetails')}
            </Link>
          </div>
        }
      />
      <ItineraryTabs id={data.id} current="days" />
      <p>
        <VisibilityBadge visibility={data.visibility} isHidden={data.isHidden} />
      </p>

      {budgetError ? (
        <Alert variant="error" hint={toFriendlyError(budgetError).hint} onRetry={() => void reloadBudget()}>
          {t('budgetTotalsCouldNotBeLoaded')}
        </Alert>
      ) : null}

      <p className="field-hint itinerary-intro">
        {t('aTripIsAListOf', { date: formatCalendarDate(data.startDate) })}
      </p>

      {dayCount === 0 ? (
        <div className="add-day" id={ADD_DAY_ID}>
          <Card title={t('addYourFirstDay')}>
            <p className="field-hint">
              {t('noDaysYetStartWithDay', { date: formatCalendarDate(data.startDate) })}
            </p>
            {addDayForm}
          </Card>
        </div>
      ) : dayCount < MAX_DAYS ? (
        <div className="itinerary-days-actions">
          <button type="button" className="btn btn-primary" onClick={goToAddDay}>
            {t('addADay')}
          </button>
          <span className="field-hint">{t('newDaysGoAtTheEnd')}</span>
        </div>
      ) : null}

      {data.cityGroups.map((group) => {
        const days = data.days.filter((day) => day.dayNumber >= group.fromDayNumber && day.dayNumber <= group.toDayNumber);
        const city = cityName(group.cityId);
        return (
          <section key={days[0]?.id ?? group.fromDayNumber} className="city-group" aria-label={p(groupLabel(group, city))}>
            <h2 className="city-group-title">{city}</h2>
            <p className="city-group-meta">
              <span>{p(formatDayCount(group.dayCount))}</span>
              <span>{p(groupDates(group))}</span>
              {budget ? <span>{t('budgetInPlatformcurrencyAmount', { platformCurrency: budget.platformCurrency, amount: formatMoney(group.subtotalCents, budget.platformCurrency) })}</span> : null}
            </p>
            <ol className="day-list">
              {days.map((day) => (
                <li key={day.id}>
                  {editingId === day.id ? (
                    <div className="day-card">
                      <h3 className="day-card-title">
                        {t('dayDaynumberDate', { dayNumber: day.dayNumber, date: formatCalendarDate(day.date) })}
                      </h3>
                      <DayForm
                        countryCodes={data.countryCodes}
                        label={t('editDayDaynumber', { dayNumber: day.dayNumber })}
                        initial={draft ?? { cityId: day.cityId, notes: day.notes }}
                        onDraftChange={setDraft}
                        focusNotes
                        submitLabel={t('saveDay')}
                        onCancel={() => closeEditor(day.id)}
                        onSave={async (body) => {
                          await updateDay(id, day.id, body);
                          await mutate();
                          closeEditor(day.id);
                          toast.success(t('daySaved'));
                        }}
                      />
                    </div>
                  ) : (
                    <DayCard
                      day={day}
                      isFirst={day.dayNumber === 1}
                      isLast={day.dayNumber === dayCount}
                      moving={moving}
                      onMove={(direction) => void move(day, direction)}
                      onEdit={() => openEditor(day.id)}
                      onDelete={() => void remove(day, data)}
                    >
                      <ActivityList
                        itineraryId={id}
                        day={day}
                        currency={budget?.platformCurrency}
                        open={activityForm?.dayId === day.id ? activityForm : null}
                        draft={activityDraft}
                        onOpen={(activityId) => openActivityForm(day.id, activityId)}
                        onClose={closeActivityForm}
                        onDraftChange={setActivityDraft}
                        onChanged={() => Promise.all([mutate(), reloadBudget()])}
                      />
                    </DayCard>
                  )}
                </li>
              ))}
            </ol>
          </section>
        );
      })}

      {dayCount > 0 ? (
        <div className="add-day" id={ADD_DAY_ID}>
          {dayCount >= MAX_DAYS ? (
            <Alert>{t('thisItineraryHasMaxDaysDays', { MAX_DAYS })}</Alert>
          ) : (
            <Card title={t('addDayDaycount', { dayCount: dayCount + 1 })}>{addDayForm}</Card>
          )}
        </div>
      ) : null}
    </>
  );
}
