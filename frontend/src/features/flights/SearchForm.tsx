'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { FormActions } from '@/components/FormActions';
import { AirportPicker } from '@/components/pickers';
import { SelectField } from '@/components/SelectField';
import { TextField } from '@/components/TextField';
import { TripTypeField } from './TripTypeField';
import {
  CABIN_CLASSES,
  CABIN_LABELS,
  MAX_PASSENGERS,
  validateSearchForm,
  type SearchFormErrors,
  type SearchFormValues,
} from './searchParams';

export interface SearchFormProps {
  /** Values already in the address bar: a reload, a shared link or the Back button starts here. */
  initial: SearchFormValues;
  onSearch: (values: SearchFormValues) => void;
}

/**
 * FLT-11: the flight search form. Guests and registered users use the same form. It checks the
 * route, dates and passenger count before a request is made, then hands the validated values to the
 * page, which writes them to the URL.
 */
export function SearchForm({ initial, onSearch }: SearchFormProps) {
  const p = usePhrase();
  const t = useTranslations('searchForm');
  const [values, setValues] = useState<SearchFormValues>(initial);
  const [errors, setErrors] = useState<SearchFormErrors>({});

  function update<K extends keyof SearchFormValues>(field: K, value: SearchFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const normalized: SearchFormValues = {
      ...values,
      departureAirport: values.departureAirport.trim().toUpperCase(),
      arrivalAirport: values.arrivalAirport.trim().toUpperCase(),
      passengers: values.passengers.trim(),
    };
    const found = validateSearchForm(normalized);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setValues(normalized);
    onSearch(normalized);
  }

  return (
    <form className="flight-search-form" onSubmit={submit} noValidate aria-label={t('flightSearch')}>
      <TripTypeField value={values.tripType} onChange={(tripType) => update('tripType', tripType)} />
      <div className="flight-search-grid">
        <AirportPicker
          label={t('from')}
          placeholder={t('departureAirport')}
          required
          value={values.departureAirport}
          onChange={(value) => update('departureAirport', value)}
          error={errors.departureAirport}
        />
        <AirportPicker
          label={t('to')}
          placeholder={t('arrivalAirport')}
          required
          value={values.arrivalAirport}
          onChange={(value) => update('arrivalAirport', value)}
          error={errors.arrivalAirport}
        />
        <TextField
          label={t('departureDate')}
          type="date"
          required
          value={values.departureDate}
          onChange={(event) => update('departureDate', event.target.value)}
          error={errors.departureDate}
        />
        {values.tripType === 'ROUND_TRIP' ? (
          <TextField
            label={t('returnDate')}
            type="date"
            required
            value={values.returnDate}
            onChange={(event) => update('returnDate', event.target.value)}
            error={errors.returnDate}
          />
        ) : null}
        <TextField
          label={t('passengers')}
          type="number"
          min={1}
          max={MAX_PASSENGERS}
          step={1}
          inputMode="numeric"
          required
          hint={t('passengersWhoNeedASeatInfants')}
          value={values.passengers}
          onChange={(event) => update('passengers', event.target.value)}
          error={errors.passengers}
        />
        <SelectField
          label={t('cabin')}
          hint={t('optionalLeaveOnAnyCabinTo')}
          value={values.cabinClass}
          onChange={(event) => update('cabinClass', event.target.value)}
          error={errors.cabinClass}
        >
          <option value="">{t('anyCabin')}</option>
          {CABIN_CLASSES.map((cabin) => (
            <option key={cabin} value={cabin}>
              {p(CABIN_LABELS[cabin])}
            </option>
          ))}
        </SelectField>
      </div>
      <FormActions primaryLabel={t('searchFlights')} />
    </form>
  );
}
