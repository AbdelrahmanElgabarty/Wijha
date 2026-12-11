'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import type { HotelSearchItem } from '@/api/hotels';
import { withQuery } from '@/api/types';
import { useApi } from '@/api/useApi';
import { usePaginated } from '@/api/usePaginated';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { SelectField } from '@/components/SelectField';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { TextField } from '@/components/TextField';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/formatMoney';
import { itineraryPath, type CityGroup, type Itinerary } from '../api';
import { ItineraryNotFound, isMissing } from '../components/ItineraryNotFound';
import { ItineraryTabs } from '../components/ItineraryTabs';
import { formatCalendarDate } from '../format';
import { saveHotel, type SavedItem } from '../saved/api';
import { SaveToggle } from '../saved/SaveToggle';
import { SavedList } from '../saved/SavedList';
import { useSaved } from '../saved/useSaved';
import { useCityNames } from '../useCities';
import { hasStarted, parseHotelTab, stayOf, validateParty, type Party } from './groupStay';
import styles from './hotelsTab.module.css';

const plural = (count: number, word: string) => `${count} ${count === 1 ? word : `${word}s`}`;

function groupName(group: CityGroup, city: string): string {
  return group.fromDayNumber === group.toDayNumber
    ? `${city}, day ${group.fromDayNumber}`
    : `${city}, days ${group.fromDayNumber} to ${group.toDayNumber}`;
}

function stayText(group: CityGroup): string {
  const { checkIn, checkOut, nights } = stayOf(group);
  return `Check-in ${formatCalendarDate(checkIn)} · check-out ${formatCalendarDate(checkOut)} · ${plural(nights, 'night')}`;
}

interface StayFormProps {
  groups: CityGroup[];
  cityName: (cityId: string) => string;
  initialGroup: number;
  initialParty: Party;
  onSearch: (fromDayNumber: number, party: Party) => void;
}

function StayForm({ groups, cityName, initialGroup, initialParty, onSearch }: StayFormProps) {
  const p = usePhrase();
  const t = useTranslations('hotelsTab');
  const [fromDayNumber, setFromDayNumber] = useState(initialGroup);
  const [party, setParty] = useState(initialParty);
  const [errors, setErrors] = useState<Partial<Party>>({});
  const selected = groups.find((group) => group.fromDayNumber === fromDayNumber) ?? groups[0];

  function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateParty(party);
    setErrors(found);
    if (Object.keys(found).length === 0) onSearch(selected.fromDayNumber, { guests: party.guests.trim(), rooms: party.rooms.trim() });
  }

  return (
    <form className={styles.form} aria-label={t('findHotelsForACityStay')} noValidate onSubmit={submit}>
      <SelectField label={t('cityStay')} value={selected.fromDayNumber} onChange={(event) => setFromDayNumber(Number(event.target.value))}>
        {groups.map((group) => (
          <option key={group.fromDayNumber} value={group.fromDayNumber}>
            {p(groupName(group, cityName(group.cityId)))}
          </option>
        ))}
      </SelectField>
      <p className={styles.stay}>{p(stayText(selected))}</p>
      <div className={styles.party}>
        <TextField label={t('guests')} required inputMode="numeric" value={party.guests} error={errors.guests} onChange={(event) => setParty({ ...party, guests: event.target.value })} />
        <TextField label={t('rooms')} required inputMode="numeric" value={party.rooms} error={errors.rooms} onChange={(event) => setParty({ ...party, rooms: event.target.value })} />
      </div>
      <div className="row-actions">
        <button type="submit" className="btn btn-primary">
          {t('findHotels')}
        </button>
      </div>
    </form>
  );
}

interface SaveControls {
  /** What is saved for this itinerary now; null until the list has loaded. */
  saved: SavedItem[] | null;
  save: (hotelId: string) => Promise<unknown>;
  remove: (item: SavedItem) => Promise<unknown>;
}

function HotelCard({ hotel, stay, rooms, controls }: { hotel: HotelSearchItem; stay: { checkIn: string; checkOut: string }; rooms: number; controls: SaveControls }) {
  const t = useTranslations('hotelsTab');
  const titleId = `itinerary-hotel-${hotel.id}`;
  return (
    <article className="card" aria-labelledby={titleId}>
      <h3 id={titleId} className="card-title">
        <Link className={styles.title} href={withQuery(`/hotels/${encodeURIComponent(hotel.id)}`, stay)}>
          {hotel.name}
        </Link>
      </h3>
      <p className={styles.meta}>
        {t('citynameCountrynameStarratingOutOf5', { cityName: hotel.cityName, countryName: hotel.countryName, starRating: hotel.starRating })}
      </p>
      {hotel.enoughRooms !== false ? (
        <p>{t('freeroomsFreeroomsFreeForTheseDates', { freeRooms: hotel.freeRooms })}</p>
      ) : (
        <p className={styles.short}>
          {t('onlyFreeroomsFreeroomsFreeForThese', { freeRooms: hotel.freeRooms, rooms })}
        </p>
      )}
      <p className={styles.price}>
        {t('totalForNightsNightsValue', { nights: hotel.nights, value: hotel.enoughRooms === false ? t('cheapestSingleRoom') : '' })} <strong>{formatMoney(hotel.cheapestTotalCents, hotel.currency)}</strong>
      </p>
      <SaveToggle
        subject={hotel.name}
        ready={controls.saved !== null}
        saved={controls.saved?.find((item) => item.refId === hotel.id && item.checkIn === stay.checkIn)}
        onSave={() => controls.save(hotel.id)}
        onRemove={controls.remove}
      />
    </article>
  );
}

interface HotelListProps {
  id: string;
  search: { fromDayNumber: number; guests: number; rooms: number };
  stay: { checkIn: string; checkOut: string };
  controls: SaveControls;
}

function HotelList({ id, search, stay, controls }: HotelListProps) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelsTab');
  const list = usePaginated<HotelSearchItem>(`${itineraryPath(id)}/hotels`, search);

  if (list.error) {
    const friendly = toFriendlyError(list.error);
    const reasons = list.error instanceof ApiError ? list.error.details.map((detail) => detail.message).join(' ') : '';
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={friendly.retryable ? () => void list.revalidate() : undefined}>
        {reasons || friendly.message}
      </Alert>
    );
  }
  if (!list.data) return <Skeleton lines={5} />;
  if (list.data.total === 0) {
    return <EmptyState title={t('noHotelsAreFreeForThis')} description={t('tryFewerRoomsOrGuestsOr')} />;
  }
  return (
    <>
      <p role="status">
        {t('totalTotalFreePricesAreThe', { total: list.data.total })}
      </p>
      <div className="grid-cards">
        {list.items.map((hotel) => (
          <HotelCard key={hotel.id} hotel={hotel} stay={stay} rooms={search.rooms} controls={controls} />
        ))}
      </div>
      {list.data.totalPages > 1 ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
    </>
  );
}

function HotelsForTrip({ id, trip }: { id: string; trip: Itinerary }) {
  const p = usePhrase();
  const t = useTranslations('hotelsTab');
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const cityName = useCityNames();
  const saved = useSaved(id, 'HOTEL');
  const applied = parseHotelTab(searchParams);
  const groups = trip.cityGroups;

  if (groups.length === 0) {
    return <EmptyState title={t('addADayFirst')} description={t('hotelsAreSearchedForTheCity')} action={{ label: t('planYourDays'), href: `/itineraries/${id}` }} />;
  }

  const chosen = groups.find((group) => group.fromDayNumber === applied.group);
  const controls: SaveControls = {
    saved: saved.items,
    save: (hotelId) => saved.run(() => saveHotel(id, hotelId, chosen?.fromDayNumber ?? 0), t('hotelSavedToThisItinerary')),
    remove: saved.remove,
  };

  function results() {
    if (!applied.search) return null;
    if (!chosen) return <Alert variant="warning">{t('yourDaysHaveChangedSinceThis')}</Alert>;
    if (hasStarted(chosen)) {
      return (
        <Alert variant="warning">
          {t('thisStayHasAlreadyStartedSo')} <Link href={`/itineraries/${id}/edit`}>{t('changeTheStartDate')}</Link> {t('toSearch')}
        </Alert>
      );
    }
    const { checkIn, checkOut } = stayOf(chosen);
    return (
      <section aria-labelledby="stay-results">
        <h2 id="stay-results">{t('hotelsForChosen', { chosen: p(groupName(chosen, cityName(chosen.cityId))) })}</h2>
        <p className={styles.stay}>{p(stayText(chosen))}</p>
        <HotelList id={id} search={applied.search} stay={{ checkIn, checkOut }} controls={controls} />
      </section>
    );
  }

  return (
    <div className={styles.layout}>
      <SavedList kind="HOTEL" items={saved.items} failed={Boolean(saved.error)} onRetry={() => void saved.reload()} onRemove={saved.remove} />
      <Card title={t('whereAndWho')}>
        <StayForm
          key={searchParams.toString()}
          groups={groups}
          cityName={cityName}
          initialGroup={chosen?.fromDayNumber ?? groups[0].fromDayNumber}
          initialParty={{ guests: applied.guests, rooms: applied.rooms }}
          onSearch={(fromDayNumber, party) => router.push(`${pathname}?${new URLSearchParams({ group: String(fromDayNumber), ...party })}`)}
        />
      </Card>
      {results()}
    </div>
  );
}

/** ITN-25: pick a city stay of the itinerary and see the hotels that are free for its dates. */
export function HotelsTab({ id }: { id: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelsTab');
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
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: data.title, href: `/itineraries/${id}` }, { label: t('hotels') }]} />
      <PageHeader title={t('hotelsForTitle', { title: data.title })} description={t('seeWhichHotelsAreFreeIn')} />
      <ItineraryTabs id={id} current="hotels" />
      {/* The search lives in the address; reading it needs a Suspense boundary. */}
      <Suspense fallback={<Spinner label={t('loadingHotelSearch')} />}>
        <HotelsForTrip id={id} trip={data} />
      </Suspense>
    </>
  );
}
