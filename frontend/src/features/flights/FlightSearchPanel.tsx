'use client';

import { useMemo } from 'react';
import {
  flightSearchKey,
  isRoundTripResponse,
  type FlightSearchQuery,
  type FlightSearchResponse,
} from '@/api/flights';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { emptyMessages } from '@/components/emptyMessages';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { toFriendlyError } from '@/lib/apiError';
import { ResultsFilters } from './ResultsFilters';
import { SearchForm } from './SearchForm';
import {
  EMPTY_SELECTION,
  PAGE_SIZE,
  formFromQuery,
  searchValuesToQuery,
  type FlightSelection,
  type SearchFormValues,
} from './searchParams';
import { FlightSection, RoundTripPicker, formatTripDate as formatDate } from './TripResults';

export interface FlightSearchPanelProps {
  /** The search in the address bar, or null on `/flights` before the first search. */
  query: FlightSearchQuery | null;
  /**
   * Writes the next search, filter change or page change. `resetSelection` is set for a brand new
   * search (a different route or dates), because the legs chosen for the old search no longer apply.
   */
  onQueryChange: (query: FlightSearchQuery, options?: { resetSelection?: boolean }) => void;
  /** FLT-12: the legs already chosen. Kept in the URL by `FlightSearch`. */
  selection?: FlightSelection;
  /** FLT-12: writes a chosen leg. Omit both selection props for a read-only results list. */
  onSelectionChange?: (selection: FlightSelection) => void;
}

/**
 * FLT-11 / FLT-12 / FLT-15: the whole flight-search screen without depending on the router, so the
 * itinerary flights tab can reuse it with its own state. The page wraps it with the URL-synced
 * `FlightSearch`, which keeps every search and both chosen legs shareable and reachable with Back.
 *
 * FLT-12: for a round trip the traveller picks an outbound cabin first; only then are return options
 * shown, and they start from the chosen outbound (a return that leaves before it lands is hidden).
 */
export function FlightSearchPanel({
  query,
  onQueryChange,
  selection = EMPTY_SELECTION,
  onSelectionChange,
}: FlightSearchPanelProps) {
  const key = query ? flightSearchKey(query) : null;
  const { data, error, isLoading, mutate } = useApi<FlightSearchResponse>(key);

  const form = useMemo(() => formFromQuery(query), [query]);
  const formKey = [
    form.departureAirport,
    form.arrivalAirport,
    form.departureDate,
    form.returnDate,
    form.passengers,
    form.cabinClass,
  ].join('|');

  function search(values: SearchFormValues) {
    onQueryChange(searchValuesToQuery(values), { resetSelection: true });
  }

  return (
    <div className="flight-search">
      <section className="card flight-search-card" aria-labelledby="flight-search-heading">
        <h2 id="flight-search-heading" className="card-title">
          Search flights
        </h2>
        <SearchForm key={formKey} initial={form} onSearch={search} />
      </section>

      {!query ? (
        <section className="card flight-intro" aria-labelledby="flight-intro-heading">
          <h2 id="flight-intro-heading" className="card-title">
            Compare flights in one place
          </h2>
          <p>
            Choose a round trip or one way, where you are flying from and to, and your dates. For a round trip you pick the
            outbound first, then a return that leaves after it lands, and book both as one booking.
          </p>
          <p className="field-hint">Times are shown in each airport&apos;s own time zone and fares are per adult (children 2–11 pay half, infants 10%).</p>
        </section>
      ) : error ? (
        <FlightResultsError error={error} onRetry={() => void mutate()} />
      ) : isLoading ? (
        <FlightResultsLoading />
      ) : data ? (
        <FlightResults
          query={query}
          data={data}
          selection={selection}
          onSelectionChange={onSelectionChange}
          onQueryChange={onQueryChange}
        />
      ) : null}
    </div>
  );
}

function FlightResults({
  query,
  data,
  selection,
  onSelectionChange,
  onQueryChange,
}: {
  query: FlightSearchQuery;
  data: FlightSearchResponse;
  selection: FlightSelection;
  onSelectionChange?: (selection: FlightSelection) => void;
  onQueryChange: (query: FlightSearchQuery) => void;
}) {
  const roundTrip = isRoundTripResponse(data);
  const outbound = roundTrip ? data.outbound : data;
  const inbound = roundTrip ? data.return : null;
  const totalPages = roundTrip ? Math.max(data.outbound.totalPages, data.return.totalPages) : outbound.totalPages;
  const empty = outbound.items.length === 0 && (!inbound || inbound.items.length === 0);
  /** The two-step flow is only for a round trip opened from the URL-aware page (not the read-only reuse). */
  const selectable = roundTrip && Boolean(onSelectionChange);
  /** Every result is priced in the one platform currency (PAY-04), so the first result names it. */
  const currency = outbound.items[0]?.currency ?? inbound?.items[0]?.currency;

  return (
    <section className="flight-results" aria-labelledby="flight-results-heading">
      <div className="flight-results-header">
        <div>
          <h2 id="flight-results-heading" className="flight-results-title">
            {query.departureAirport} <span aria-hidden="true">&#8594;</span> {query.arrivalAirport}
          </h2>
          <p className="flight-results-summary">
            {formatDate(query.departureDate)}
            {query.returnDate ? ` – ${formatDate(query.returnDate)}` : ''} · {query.passengers}{' '}
            {query.passengers === 1 ? 'passenger' : 'passengers'} · {roundTrip ? 'Round trip' : 'One way'}
          </p>
        </div>
        <p className="flight-results-count" aria-live="polite">
          {roundTrip
            ? `${outbound.total} outbound · ${data.return.total} return`
            : `${outbound.total} ${outbound.total === 1 ? 'flight' : 'flights'}`}
        </p>
      </div>

      <ResultsFilters
        key={`${query.minPrice ?? ''}-${query.maxPrice ?? ''}-${query.sort}-${query.order}`}
        query={query}
        onApply={onQueryChange}
        currency={currency}
      />

      {empty ? (
        <EmptyState {...emptyMessages.flightSearch} />
      ) : (
        <>
          {!roundTrip ? (
            <FlightSection title="Flights" page={outbound} passengers={query.passengers} />
          ) : selectable ? (
            <RoundTripPicker
              route={query}
              passengers={query.passengers}
              outbound={outbound}
              inbound={inbound!}
              selection={selection}
              onSelectionChange={onSelectionChange!}
            />
          ) : (
            <>
              <FlightSection
                title="Outbound flights"
                description={`${query.departureAirport} to ${query.arrivalAirport} on ${formatDate(query.departureDate)}`}
                page={outbound}
                passengers={query.passengers}
              />
              <FlightSection
                title="Return flights"
                description={`${query.arrivalAirport} to ${query.departureAirport} on ${formatDate(query.returnDate ?? '')}`}
                page={inbound!}
                passengers={query.passengers}
              />
            </>
          )}

          <Pagination
            page={query.page ?? 1}
            totalPages={totalPages}
            limit={query.limit ?? PAGE_SIZE}
            total={roundTrip ? undefined : outbound.total}
            onPageChange={(page) => onQueryChange({ ...query, page })}
          />
        </>
      )}
    </section>
  );
}

function FlightResultsLoading() {
  return (
    <div className="card flight-loading" aria-busy="true">
      <Spinner label="Loading flights" />
      <Skeleton lines={4} />
    </div>
  );
}

function FlightResultsError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { message, hint } = toFriendlyError(error);
  return (
    <Alert variant="error" title="Could not load flights" hint={hint} onRetry={onRetry}>
      {message}
    </Alert>
  );
}

