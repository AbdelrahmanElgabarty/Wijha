'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRef, useState, type FormEvent } from 'react';
import type { FlightBookingListItem } from '@/api/flightBookings';
import type { HotelBooking } from '@/api/hotelBookings';
import { allKey, fetchAll, type AllItems } from '@/api/referenceData';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { useConfirm } from '@/components/ConfirmProvider';
import { EmptyState } from '@/components/EmptyState';
import { FormActions } from '@/components/FormActions';
import { PageHeader } from '@/components/PageHeader';
import { SelectField } from '@/components/SelectField';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import type { FriendlyError } from '@/lib/apiError';
import { formatMoney } from '@/lib/formatMoney';
import {
  itineraryBookingsPath,
  itineraryPath,
  linkBooking,
  unlinkBooking,
  type Itinerary,
  type ItineraryBookingLink,
} from '../api';
import { SUMMARY_LABELS, splitSaveError } from '../budget';
import { ItineraryNotFound, isMissing } from '../components/ItineraryNotFound';
import { ItineraryTabs } from '../components/ItineraryTabs';
import { formatCalendarDate } from '../format';
import { choiceValue, linkableChoices, linkTitle, parseChoiceValue } from './bookingChoices';
import styles from './bookings.module.css';

const FLIGHT_BOOKINGS = '/api/flight-bookings';
const HOTEL_BOOKINGS = '/api/hotel-bookings';

function useAll<T>(path: string | null) {
  return useApi<AllItems<T>>(path === null ? null : allKey(path), { fetcher: fetchAll });
}

type Day = Itinerary['days'][number];
const dayLabel = (day: Day) => `Day ${day.dayNumber} · ${formatCalendarDate(day.date)}`;

const without = (errors: Record<string, string>, field: string) => Object.fromEntries(Object.entries(errors).filter(([key]) => key !== field));

interface LinkFormProps {
  id: string;
  days: Day[];
  choices: ReturnType<typeof linkableChoices>;
  onLinked: () => Promise<unknown>;
}

function LinkForm({ id, days, choices, onLinked }: LinkFormProps) {
  const p = usePhrase();
  const t = useTranslations('bookingsTab');
  const toast = useToast();
  const [choice, setChoice] = useState('');
  const [dayId, setDayId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<FriendlyError | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setBanner(null);
    const picked = parseChoiceValue(choice);
    const invalid: Record<string, string> = {};
    if (!picked) invalid.booking = t('chooseABooking');
    if (!dayId) invalid.day = t('chooseADay');
    setErrors(invalid);
    if (!picked || !dayId) return;
    setSaving(true);
    try {
      await linkBooking(id, { bookingType: picked.type, bookingId: picked.id, dayId });
      await onLinked();
      setChoice('');
      setDayId('');
      toast.success(t('bookingLinked'));
    } catch (failure) {
      const split = splitSaveError(failure, ['bookingId', 'dayId']);
      setErrors({ ...(split.fieldErrors.bookingId ? { booking: split.fieldErrors.bookingId } : {}), ...(split.fieldErrors.dayId ? { day: split.fieldErrors.dayId } : {}) });
      setBanner(split.banner);
    } finally {
      setSaving(false);
    }
  }

  const flights = choices.filter((item) => item.type === 'FLIGHT');
  const hotels = choices.filter((item) => item.type === 'HOTEL');
  const option = (item: (typeof choices)[number]) => (
    <option key={choiceValue(item.type, item.id)} value={choiceValue(item.type, item.id)}>
      {item.title} · {item.detail}
    </option>
  );

  return (
    <form className={styles.form} aria-label={t('linkABooking')} noValidate onSubmit={(event) => void submit(event)}>
      <SelectField label={t('booking')} required value={choice} error={errors.booking} onChange={(event) => {
          setChoice(event.target.value);
          setErrors((now) => without(now, 'booking'));
        }}>
        <option value="">{t('chooseABooking2')}</option>
        {flights.map(option)}
        {hotels.map(option)}
      </SelectField>
      <SelectField label={t('day')} required value={dayId} error={errors.day} onChange={(event) => {
          setDayId(event.target.value);
          setErrors((now) => without(now, 'day'));
        }}>
        <option value="">{t('chooseADay2')}</option>
        {days.map((day) => (
          <option key={day.id} value={day.id}>
            {p(dayLabel(day))}
          </option>
        ))}
      </SelectField>
      {banner ? (
        <Alert variant="error" hint={banner.hint}>
          {banner.message}
        </Alert>
      ) : null}
      <FormActions primaryLabel={t('linkBooking')} submitting={saving} submittingLabel={t('linking')} />
    </form>
  );
}

interface LinkedProps {
  links: ItineraryBookingLink[];
  days: Day[];
  flights: FlightBookingListItem[];
  hotels: HotelBooking[];
  onUnlink: (link: ItineraryBookingLink, title: string) => void;
}

function LinkedBookings({ links, days, flights, hotels, onUnlink }: LinkedProps) {
  const p = usePhrase();
  const t = useTranslations('bookingsTab');
  if (links.length === 0) {
    return <EmptyState headingLevel={3} title={t('noBookingsLinkedYet')} description={t('linkAConfirmedFlightOrHotel')} />;
  }
  return (
    <ul className={styles.links} aria-label={t('linkedBookings')}>
      {links.map((link) => {
        const title = p(linkTitle(link, flights, hotels));
        const day = days.find((candidate) => candidate.id === link.dayId);
        return (
          <li key={link.id} className="card">
            <h3 className="card-title">{title}</h3>
            <p className={styles.meta}>{day ? p(dayLabel(day)) : t('aDayThatWasRemoved')}</p>
            <p className={styles.amount}>
              {formatMoney(link.amountCents, link.currency)} · {p(SUMMARY_LABELS[link.category])}
            </p>
            {link.counted ? null : <p className="field-hint">{t('cancelledNotCountedInTheBudget')}</p>}
            <div className="row-actions">
              <button type="button" className="btn btn-sm btn-quiet-danger" aria-label={t('unlinkTitle', { title })} onClick={() => onUnlink(link, title)}>
                {t('unlink')}
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BookingsForTrip({ id, trip }: { id: string; trip: Itinerary }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('bookingsTab');
  const confirm = useConfirm();
  const toast = useToast();
  const linksList = useAll<ItineraryBookingLink>(itineraryBookingsPath(id));
  const flightsList = useAll<FlightBookingListItem>(FLIGHT_BOOKINGS);
  const hotelsList = useAll<HotelBooking>(HOTEL_BOOKINGS);
  const headingRef = useRef<HTMLHeadingElement>(null);

  if (trip.days.length === 0) {
    return <EmptyState title={t('addADayFirst')} description={t('aBookingIsLinkedToOne')} action={{ label: t('planYourDays'), href: `/itineraries/${id}` }} />;
  }

  const firstError = linksList.error ?? flightsList.error ?? hotelsList.error;
  if (firstError) {
    const friendly = toFriendlyError(firstError);
    return (
      <Alert
        variant="error"
        hint={friendly.hint}
        onRetry={() => {
          void linksList.mutate();
          void flightsList.mutate();
          void hotelsList.mutate();
        }}
      >
        {friendly.message}
      </Alert>
    );
  }
  if (!linksList.data || !flightsList.data || !hotelsList.data) return <Skeleton lines={5} />;

  const links = linksList.data.items;
  const flights = flightsList.data.items;
  const hotels = hotelsList.data.items;
  const choices = linkableChoices(flights, hotels, links);

  async function unlink(link: ItineraryBookingLink, title: string) {
    let removed = false;
    let failed = false;
    try {
      removed = await confirm({
        title: t('unlinkThisBooking'),
        message: t('titleStaysBookedItsPriceLeaves', { title }),
        confirmLabel: t('unlinkBooking'),
        cancelLabel: t('keepLink'),
        destructive: true,
        onConfirm: () => unlinkBooking(id, link.id),
      });
      if (removed) toast.success(t('bookingUnlinked'));
    } catch (failure) {
      failed = true;
      const { message, hint } = toFriendlyError(failure);
      toast.error(`${message} ${hint}`);
    }
    // Cancelled: nothing changed, so nothing to re-read and the keyboard stays where the dialog put it.
    if (!removed && !failed) return;
    await linksList.mutate().catch(() => undefined);
    if (removed) headingRef.current?.focus();
  }

  return (
    <div className={styles.layout}>
      <Card title={t('linkABooking')} headingLevel={2}>
        {choices.length === 0 ? (
          <>
            <EmptyState headingLevel={3} title={t('noConfirmedBookingsToLink')} description={t('onlyConfirmedFlightsAndHotelsCan')} />
            <p className={styles.find}>
              <Link href="/flights">{t('findAFlight')}</Link> · <Link href="/hotels">{t('findAHotel')}</Link>
            </p>
          </>
        ) : (
          <LinkForm id={id} days={trip.days} choices={choices} onLinked={() => linksList.mutate()} />
        )}
      </Card>
      <section aria-labelledby="linked-heading">
        <h2 id="linked-heading" ref={headingRef} tabIndex={-1}>
          {t('linkedBookings')}
        </h2>
        <LinkedBookings links={links} days={trip.days} flights={flights} hotels={hotels} onUnlink={(link, title) => void unlink(link, title)} />
      </section>
    </div>
  );
}

/** ITN-27: link my confirmed flight and hotel bookings to the days of an itinerary; their price feeds the budget. */
export function BookingsTab({ id }: { id: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('bookingsTab');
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
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: data.title, href: `/itineraries/${id}` }, { label: t('bookings') }]} />
      <PageHeader title={t('bookingsForTitle', { title: data.title })} description={t('linkTheFlightsAndHotelsYou')} />
      <ItineraryTabs id={id} current="bookings" />
      <BookingsForTrip id={id} trip={data} />
    </>
  );
}
