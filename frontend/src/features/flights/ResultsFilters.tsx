'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import type { FlightSearchQuery } from '@/api/flights';
import { SelectField } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import {
  SORT_OPTIONS,
  centsToPriceInput,
  parseSortChoice,
  priceInputToCents,
  sortChoiceOf,
  type SearchFilters,
} from './searchParams';

export interface ResultsFiltersProps {
  query: FlightSearchQuery;
  /** Applies the refined query: the page writes it to the URL and the results reload. */
  onApply: (query: FlightSearchQuery) => void;
  /** The platform currency the results are priced in (PAY-04), shown in the price labels; left out when there are no results to read it from. */
  currency?: string;
}

interface Errors {
  minPrice?: string;
  maxPrice?: string;
}

/**
 * FLT-15: price range (per passenger, typed in the platform currency and sent as integer minor units) and sort order.
 * Applying keeps the route, dates, passengers and cabin, and goes back to page 1.
 */
export function ResultsFilters({ query, onApply, currency }: ResultsFiltersProps) {
  const p = usePhrase();
  const t = useTranslations('resultsFilters');
  const unit = currency ? ` (${currency})` : '';
  const [minPrice, setMinPrice] = useState(centsToPriceInput(query.minPrice));
  const [maxPrice, setMaxPrice] = useState(centsToPriceInput(query.maxPrice));
  const [sortChoice, setSortChoice] = useState(sortChoiceOf(query.sort ?? 'departureTime', query.order ?? 'asc'));
  const [errors, setErrors] = useState<Errors>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const min = priceInputToCents(minPrice);
    const max = priceInputToCents(maxPrice);
    const found: Errors = {};
    if (min === null) found.minPrice = t('enterAPriceOf0Or');
    if (max === null) found.maxPrice = t('enterAPriceOf0Or');
    if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
      found.minPrice = t('theMinimumPriceCannotBeMore');
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const { sort, order } = parseSortChoice(sortChoice);
    const next: FlightSearchQuery = { ...query, sort, order, page: 1 };
    if (min !== null && min !== undefined) next.minPrice = min;
    else delete next.minPrice;
    if (max !== null && max !== undefined) next.maxPrice = max;
    else delete next.maxPrice;
    onApply(next);
  }

  const filters: Pick<SearchFilters, 'sort' | 'order'> = parseSortChoice(sortChoice);

  return (
    <form className="flight-filters" onSubmit={submit} noValidate aria-label={t('filterAndSortFlights')}>
      <SelectField label={t('sortBy')} value={sortChoice} onChange={(event) => setSortChoice(event.target.value)}>
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {p(option.label)}
          </option>
        ))}
      </SelectField>
      <TextField
        label={t('minPriceUnit', { unit })}
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        hint={t('perPassenger')}
        value={minPrice}
        onChange={(event) => setMinPrice(event.target.value)}
        error={errors.minPrice}
      />
      <TextField
        label={t('maxPriceUnit', { unit })}
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        hint={t('perPassenger')}
        value={maxPrice}
        onChange={(event) => setMaxPrice(event.target.value)}
        error={errors.maxPrice}
      />
      <div className="flight-filters-action">
        <button type="submit" className="btn">
          {t('applyFilters')}
        </button>
        <span className="field-hint" aria-live="polite">
          {t('valueValue2', { value: filters.sort ?? 'departureTime', value2: filters.order ?? 'desc' })}
        </span>
      </div>
    </form>
  );
}
