'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { ReferencePicker } from '@/components/ReferencePicker';
import { useCountries } from '../useCountries';

interface CountryMultiPickerProps {
  value: string[];
  onChange: (codes: string[]) => void;
  error?: string;
}

/** ITN-01: one or more countries from the predefined list. Each pick becomes a removable chip. */
export function CountryMultiPicker({ value, onChange, error }: CountryMultiPickerProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('countryMultiPicker');
  const { countries, error: loadError, isLoading, nameOf } = useCountries();
  const options = countries
    .filter((country) => !value.includes(country.code))
    .map((country) => ({ value: country.code, label: country.name, detail: country.code }));

  return (
    <div className="country-multi">
      <ReferencePicker
        label={t('countries')}
        // Not `required`: that would mark the always-empty search box as missing even after countries are chosen.
        hint={t('requiredAddEveryCountryYouPlan')}
        options={options}
        value=""
        onChange={(code) => {
          if (code) onChange([...value, code]);
        }}
        error={error}
        isLoading={isLoading}
        loadError={loadError ? t('couldNotLoadTheListHint', { hint: toFriendlyError(loadError).hint }) : undefined}
        placeholder={t('typeACountryName')}
      />
      {value.length > 0 ? (
        <ul className="chip-list" aria-label={t('chosenCountries')}>
          {value.map((code) => (
            <li key={code} className="chip">
              <span>{p(nameOf(code))}</span>
              <button
                type="button"
                className="chip-remove"
                aria-label={t('removeCode', { code: p(nameOf(code)) })}
                onClick={() => onChange(value.filter((other) => other !== code))}
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
