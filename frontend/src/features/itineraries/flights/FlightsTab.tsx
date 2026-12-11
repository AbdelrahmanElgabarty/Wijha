'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { withQuery } from '@/api/types';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { AirportPicker } from '@/components/pickers';
import { SelectField } from '@/components/SelectField';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { TextField } from '@/components/TextField';
import { CABIN_CLASSES, CABIN_LABELS } from '@/features/flights/searchParams';
import { TripTypeField } from '@/features/flights/TripTypeField';
import { ApiError } from '@/lib/api';
import { formatInZone } from '@/lib/formatInZone';
import { itineraryPath, type Itinerary } from '../api';
import { ItineraryNotFound, isMissing } from '../components/ItineraryNotFound';
import { ItineraryTabs } from '../components/ItineraryTabs';
import { saveFlight } from '../saved/api';
import { SavedList } from '../saved/SavedList';
import { useSaved } from '../saved/useSaved';
import { useCityNames } from '../useCities';
import { FlightResults, type FlightSaveControls, type ItineraryFlights } from './FlightResults';
import { flightTabQuery, parseFlightTab, validateFlightTab, type FlightTabErrors, type FlightTabSearch, type FlightTabValues } from './flightTab';
import styles from './flightsTab.module.css';

const PAGE_SIZE = 10;
const calendarDate = (date: string) => formatInZone(`${date}T00:00:00.000Z`, 'UTC', { dateOnly: true });

function FlightForm({ initial, serverErrors, onSearch }: { initial: FlightTabValues; serverErrors: FlightTabErrors; onSearch: (values: FlightTabValues) => void }) {
  const p = usePhrase();
  const t = useTranslations('flightsTab');
  const [values, setValues] = useState(initial);
  const [checked, setChecked] = useState<FlightTabErrors>({});
  // The backend's field errors stay until a new search replaces this form: sending the same search again
  // changes nothing in the address, so hiding them would leave the page with no message at all.
  const errors = Object.keys(checked).length > 0 ? checked : serverErrors;
  const set = (change: Partial<FlightTabValues>) => setValues((current) => ({ ...current, ...change }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateFlightTab(values);
    setChecked(found);
    if (Object.keys(found).length === 0) onSearch(values);
  }

  return (
    <form className={styles.form} aria-label={t('findFlightsForThisTrip')} noValidate onSubmit={submit}>
      <AirportPicker label={t('flyingFrom')} required value={values.departureAirport} onChange={(departureAirport) => set({ departureAirport })} error={errors.departureAirport} />
      <TripTypeField value={values.tripType} onChange={(tripType) => set({ tripType })} />
      <div className={styles.pair}>
        <TextField label={t('outboundDate')} type="date" required value={values.departureDate} error={errors.departureDate} onChange={(event) => set({ departureDate: event.target.value })} />
        {values.tripType === 'ROUND_TRIP' ? (
          <TextField label={t('returnDate')} type="date" required value={values.returnDate} error={errors.returnDate} onChange={(event) => set({ returnDate: event.target.value })} />
        ) : null}
        <TextField label={t('passengers')} required inputMode="numeric" value={values.passengers} error={errors.passengers} onChange={(event) => set({ passengers: event.target.value })} />
        <SelectField label={t('cabin')} value={values.cabinClass} error={errors.cabinClass} onChange={(event) => set({ cabinClass: event.target.value })}>
          <option value="">{t('anyCabin')}</option>
          {CABIN_CLASSES.map((cabin) => (
            <option key={cabin} value={cabin}>
              {p(CABIN_LABELS[cabin])}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary">
          {t('findFlights')}
        </button>
      </div>
    </form>
  );
}

/** The page of one search. Mounted anew for each search, so a new search starts on page 1. */
function FlightSearchResults({ id, search, initial, onSearch, controls }: { id: string; search: FlightTabSearch | null; initial: FlightTabValues; onSearch: (values: FlightTabValues) => void; controls: FlightSaveControls }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightsTab');
  const [page, setPage] = useState(1);
  const key = search ? withQuery(`${itineraryPath(id)}/flights`, { ...search, page, limit: PAGE_SIZE }) : null;
  const { data, error, mutate } = useApi<ItineraryFlights>(key);

  const details = error instanceof ApiError ? error.details : [];
  const airportError = details.find((detail) => detail.field === 'departureAirport')?.message;
  const otherReasons = details.filter((detail) => detail.field !== 'departureAirport').map((detail) => detail.message).join(' ');

  function results() {
    if (!search) return null;
    if (error) {
      // An airport problem is shown on the airport box.
      if (airportError && !otherReasons) return null;
      const friendly = toFriendlyError(error);
      return (
        <Alert variant="error" hint={friendly.hint} onRetry={friendly.retryable ? () => void mutate() : undefined}>
          {otherReasons || friendly.message}
        </Alert>
      );
    }
    if (!data) return <Skeleton lines={5} />;
    return (
      <section aria-labelledby="flight-tab-results">
        <h2 id="flight-tab-results">
          {t('flightsFromDepartureairportOnDateValue', { departureAirport: data.departureAirport, date: calendarDate(data.departureDate), value: data.returnDate ? t('backOnDate', { date: calendarDate(data.returnDate) }) : '' })}
        </h2>
        <p className="field-hint">{t('timesAreShownInEachAirports')}</p>
        <FlightResults data={data} passengers={search.passengers} page={page} onPageChange={setPage} controls={controls} />
      </section>
    );
  }

  return (
    <div className={styles.layout}>
      <Card title={t('yourFlight')}>
        <FlightForm key={airportError ?? 'form'} initial={initial} serverErrors={airportError ? { departureAirport: airportError } : {}} onSearch={onSearch} />
      </Card>
      {results()}
    </div>
  );
}

function FlightsForTrip({ id, trip }: { id: string; trip: Itinerary }) {
  const t = useTranslations('flightsTab');
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const cityName = useCityNames();
  const saved = useSaved(id, 'FLIGHT');

  if (trip.days.length === 0) {
    return <EmptyState title={t('addADayFirst')} description={t('flightsAreSearchedToTheCity')} action={{ label: t('planYourDays'), href: `/itineraries/${id}` }} />;
  }

  const applied = parseFlightTab(searchParams, trip);
  return (
    <>
      <p>{t('flyingToCityidTheCityOf', { cityId: cityName(trip.days[0].cityId) })}</p>
      <SavedList kind="FLIGHT" items={saved.items} failed={Boolean(saved.error)} onRetry={() => void saved.reload()} onRemove={saved.remove} />
      <FlightSearchResults
        key={searchParams.toString()}
        id={id}
        search={applied.search}
        initial={applied.values}
        controls={{ saved: saved.items, save: (flightId) => saved.run(() => saveFlight(id, flightId), t('flightSavedToThisItinerary')), remove: saved.remove }}
        onSearch={(values) => router.push(`${pathname}?${flightTabQuery(values)}`)}
      />
    </>
  );
}

/** ITN-26: flights from an airport the traveller chooses to the city the itinerary starts in. */
export function FlightsTab({ id }: { id: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('flightsTab');
  const { data, error, isLoading, mutate } = useApi<Itinerary>(itineraryPath(id));

  if (error && isMissing(error)) return <ItineraryNotFound />;
  if (!data) {
    if (isLoading) return <Spinner label={t('loadingItinerary')} />;
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: data.title, href: `/itineraries/${id}` }, { label: t('flights') }]} />
      <PageHeader title={t('flightsForTitle', { title: data.title })} description={t('searchFlightsToTheStartOf')} />
      <ItineraryTabs id={id} current="flights" />
      {/* The search lives in the address; reading it needs a Suspense boundary. */}
      <Suspense fallback={<Spinner label={t('loadingFlightSearch')} />}>
        <FlightsForTrip id={id} trip={data} />
      </Suspense>
    </>
  );
}
