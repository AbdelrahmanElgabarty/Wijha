'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { allKey, fetchAll } from '@/api/referenceData';
import type { Airport, AllItems, City, Country, Currency } from '@/api/referenceData';
import { useApi } from '@/api/useApi';
import { ReferencePicker } from './ReferencePicker';
import type { PickerOption, ReferencePickerProps } from './ReferencePicker';

/** What every picker accepts: the ReferencePicker props minus the list it loads itself. The label has a default. */
export type PickerProps = Omit<ReferencePickerProps, 'options' | 'isLoading' | 'loadError' | 'notice' | 'label'> & { label?: string };

/** Loads a whole reference list once (SWR-cached and shared by every picker on the page) and maps it to options. */
function useOptions<T>(key: string, toOption: (item: T) => PickerOption) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('pickers');
  const { data, error, isLoading } = useApi<AllItems<T>>(key, { fetcher: fetchAll });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  return {
    options: items.map(toOption),
    isLoading,
    loadError: error ? t('couldNotLoadTheListHint', { hint: toFriendlyError(error).hint }) : undefined,
    notice:
      total > items.length
        ? t('onlyTheFirstItemcountOfTotal', { itemCount: items.length.toLocaleString('en-US'), total: total.toLocaleString('en-US') })
        : undefined,
  };
}

/** FLT-02: choose an airport; the value is its IATA code (what flight search and flights use). */
export function AirportPicker({ label = 'Airport', ...props }: PickerProps) {
  const list = useOptions<Airport>(allKey('/api/airports'), (a) => ({
    value: a.iataCode,
    label: a.name,
    detail: `${a.iataCode} · ${a.city.name}, ${a.country.name}`,
  }));
  return <ReferencePicker label={label} {...list} {...props} />;
}

/** GEN-12: choose a country; the value is its official two-letter code. */
export function CountryPicker({ label = 'Country', ...props }: PickerProps) {
  const list = useOptions<Country>(allKey('/api/countries'), (c) => ({ value: c.code, label: c.name, detail: c.code }));
  return <ReferencePicker label={label} {...list} {...props} />;
}

/**
 * GEN-12: choose a city, optionally only of one country (`countryCode`, filtered by the API) or of several
 * (`countryCodes`, filtered here from the shared full list); the value is the official city id.
 */
export function CityPicker({
  label = 'City',
  countryCode,
  countryCodes,
  trip,
  ...props
}: PickerProps & {
  countryCode?: string;
  countryCodes?: readonly string[];
  /** Final test G5: list the trip's own cities first (days in order), then its countries' cities, then the rest. */
  trip?: { cityIds: readonly string[]; countryCodes: readonly string[] };
}) {
  const list = useOptions<City>(allKey('/api/cities', { countryCode }), (c) => ({
    value: c.cityId,
    label: c.name,
    detail: c.countryCode,
  }));
  const filtered = countryCodes ? list.options.filter((option) => countryCodes.includes(option.detail ?? '')) : list.options;
  const options = trip ? tripFirst(filtered, trip) : filtered;
  return <ReferencePicker label={label} {...list} options={options} {...props} />;
}

/** "In this trip" (the days' cities, in day order, each once), then "In this trip's countries", then "Other cities". */
export function tripFirst(
  options: PickerOption[],
  trip: { cityIds: readonly string[]; countryCodes: readonly string[] },
): PickerOption[] {
  const byId = new Map(options.map((option) => [option.value, option]));
  const inTrip = [...new Set(trip.cityIds)].flatMap((id) => {
    const option = byId.get(id);
    return option ? [{ ...option, group: 'In this trip' }] : [];
  });
  const taken = new Set(inTrip.map((option) => option.value));
  const inCountries = options
    .filter((option) => !taken.has(option.value) && trip.countryCodes.includes(option.detail ?? ''))
    .map((option) => ({ ...option, group: "In this trip's countries" }));
  inCountries.forEach((option) => taken.add(option.value));
  const others = options.filter((option) => !taken.has(option.value)).map((option) => ({ ...option, group: 'Other cities' }));
  return [...inTrip, ...inCountries, ...others];
}

/** GEN-12: choose a currency; the value is its official code. */
export function CurrencyPicker({ label = 'Currency', ...props }: PickerProps) {
  const list = useOptions<Currency>(allKey('/api/currencies'), (c) => ({ value: c.code, label: c.code }));
  return <ReferencePicker label={label} {...list} {...props} />;
}
