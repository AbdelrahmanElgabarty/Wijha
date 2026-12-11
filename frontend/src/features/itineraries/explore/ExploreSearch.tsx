'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { Schema } from '@/api/types';
import { usePaginated } from '@/api/usePaginated';
import { Alert } from '@/components/Alert';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { CityPicker, CountryPicker } from '@/components/pickers';
import { Skeleton } from '@/components/Skeleton';
import { TextField } from '@/components/TextField';
import { formatCalendarDate, formatDayCount } from '../format';
import { useCountries } from '../useCountries';
import { exploreQuery, KEYWORD_MAX_LENGTH, parseExploreParams, validateExplore, type ExploreErrors, type ExploreValues } from './exploreFilters';
import styles from './explore.module.css';
import { FavouriteButton } from '@/features/favourites/FavouriteButton';

type PublicRow = Schema<'PublicItineraryRowDto'>;

function ExploreForm({ initial, onSearch }: { initial: ExploreValues; onSearch: (values: ExploreValues) => void }) {
  const t = useTranslations('exploreSearch');
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ExploreErrors>({});
  const set = (change: Partial<ExploreValues>) => setValues((current) => ({ ...current, ...change }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateExplore(values);
    setErrors(found);
    if (Object.keys(found).length === 0) onSearch(values);
  }

  return (
    <form className={styles.form} aria-label={t('searchPublicItineraries')} noValidate onSubmit={submit}>
      <TextField
        label={t('keyword')}
        hint={t('aTitleCountryOrCity')}
        maxLength={KEYWORD_MAX_LENGTH}
        value={values.q}
        onChange={(event) => set({ q: event.target.value })}
      />
      <div className={styles.filters}>
        {/* A city belongs to one country, so choosing another country clears it. */}
        <CountryPicker value={values.countryCode} onChange={(countryCode) => set({ countryCode, cityId: '' })} />
        <CityPicker value={values.cityId} countryCode={values.countryCode || undefined} onChange={(cityId) => set({ cityId })} />
        <TextField label={t('fewestDays')} inputMode="numeric" value={values.minDays} error={errors.minDays} onChange={(event) => set({ minDays: event.target.value })} />
        <TextField label={t('mostDays')} inputMode="numeric" value={values.maxDays} error={errors.maxDays} onChange={(event) => set({ maxDays: event.target.value })} />
      </div>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary">
          {t('search')}
        </button>
      </div>
    </form>
  );
}

function ExploreResults({ filters }: { filters: ExploreValues }) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('exploreSearch');
  const list = usePaginated<PublicRow>('/api/itineraries/public/search', { ...filters });
  const { nameOf } = useCountries();
  const filtered = exploreQuery(filters) !== '';

  if (list.error) {
    const friendly = toFriendlyError(list.error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void list.revalidate()}>
        {friendly.message}
      </Alert>
    );
  }
  if (!list.data) return <Skeleton lines={5} />;
  if (list.data.total === 0) {
    return filtered ? (
      <EmptyState title={t('noItinerariesMatch')} description={t('tryFewerFiltersOrAnotherKeyword')} action={{ label: t('clearFilters'), href: '/explore' }} />
    ) : (
      <EmptyState title={t('noPublicItinerariesYet')} description={t('whenATravellerMakesATrip')} />
    );
  }

  return (
    <>
      <ul className={`grid-cards ${styles.results}`} aria-label={t('publicItineraries')}>
        {list.items.map((trip) => (
          <li key={trip.id} className="card">
            <h2 className="card-title">
              <Link className={styles.title} href={`/explore/${trip.id}`}>
                {trip.title}
              </Link>
            </h2>
            <p className={styles.countries}>{trip.countryCodes.map(nameOf).join(', ')}</p>
            <p className={styles.meta}>
              <span>{p(formatDayCount(trip.dayCount))}</span>
              <span>{t('startsDate', { date: formatCalendarDate(trip.startDate) })}</span>
            </p>
            <p className="row-actions">
              <FavouriteButton type="ITINERARY" itemId={trip.id} itemName={trip.title} />
            </p>
          </li>
        ))}
      </ul>
      {list.data.totalPages > 1 ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </>
  );
}

/** ITN-21: search public itineraries. The address holds the applied search, so it can be shared and Back works. */
export function ExploreSearch() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const applied = parseExploreParams(searchParams);
  const key = exploreQuery(applied);

  return (
    <div className={styles.search}>
      <ExploreForm
        key={key}
        initial={applied}
        onSearch={(values) => {
          const query = exploreQuery(values);
          router.push(query ? `${pathname}?${query}` : pathname);
        }}
      />
      <ExploreResults filters={applied} />
    </div>
  );
}
