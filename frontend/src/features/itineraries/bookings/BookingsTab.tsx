'use client';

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
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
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
    if (!picked) invalid.booking = 'Choose a booking.';
    if (!dayId) invalid.day = 'Choose a day.';
    setErrors(invalid);
    if (!picked || !dayId) return;
    setSaving(true);
    try {
      await linkBooking(id, { bookingType: picked.type, bookingId: picked.id, dayId });
      await onLinked();
      setChoice('');
      setDayId('');
      toast.success('Booking linked.');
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
    <form className={styles.form} aria-label="Link a booking" noValidate onSubmit={(event) => void submit(event)}>
      <SelectField label="Booking" required value={choice} error={errors.booking} onChange={(event) => {
          setChoice(event.target.value);
          setErrors((now) => without(now, 'booking'));
        }}>
        <option value="">Choose a booking</option>
        {flights.map(option)}
        {hotels.map(option)}
      </SelectField>
      <SelectField label="Day" required value={dayId} error={errors.day} onChange={(event) => {
          setDayId(event.target.value);
          setErrors((now) => without(now, 'day'));
        }}>
        <option value="">Choose a day</option>
        {days.map((day) => (
          <option key={day.id} value={day.id}>
            {dayLabel(day)}
          </option>
        ))}
      </SelectField>
      {banner ? (
        <Alert variant="error" hint={banner.hint}>
          {banner.message}
        </Alert>
      ) : null}
      <FormActions primaryLabel="Link booking" submitting={saving} submittingLabel="Linking…" />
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
  if (links.length === 0) {
    return <EmptyState headingLevel={3} title="No bookings linked yet" description="Link a confirmed flight or hotel to a day and its price joins the budget." />;
  }
  return (
    <ul className={styles.links} aria-label="Linked bookings">
      {links.map((link) => {
        const title = linkTitle(link, flights, hotels);
        const day = days.find((candidate) => candidate.id === link.dayId);
        return (
          <li key={link.id} className="card">
            <h3 className="card-title">{title}</h3>
            <p className={styles.meta}>{day ? dayLabel(day) : 'A day that was removed'}</p>
            <p className={styles.amount}>
              {formatMoney(link.amountCents, link.currency)} · {SUMMARY_LABELS[link.category]}
            </p>
            {link.counted ? null : <p className="field-hint">Cancelled: not counted in the budget.</p>}
            <div className="row-actions">
              <button type="button" className="btn btn-sm btn-quiet-danger" aria-label={`Unlink ${title}`} onClick={() => onUnlink(link, title)}>
                Unlink
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function BookingsForTrip({ id, trip }: { id: string; trip: Itinerary }) {
  const confirm = useConfirm();
  const toast = useToast();
  const linksList = useAll<ItineraryBookingLink>(itineraryBookingsPath(id));
  const flightsList = useAll<FlightBookingListItem>(FLIGHT_BOOKINGS);
  const hotelsList = useAll<HotelBooking>(HOTEL_BOOKINGS);
  const headingRef = useRef<HTMLHeadingElement>(null);

  if (trip.days.length === 0) {
    return <EmptyState title="Add a day first" description="A booking is linked to one of the days of your trip." action={{ label: 'Plan your days', href: `/itineraries/${id}` }} />;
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
        title: 'Unlink this booking?',
        message: `${title} stays booked. Its price leaves the budget of this trip.`,
        confirmLabel: 'Unlink booking',
        cancelLabel: 'Keep link',
        destructive: true,
        onConfirm: () => unlinkBooking(id, link.id),
      });
      if (removed) toast.success('Booking unlinked.');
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
      <Card title="Link a booking" headingLevel={2}>
        {choices.length === 0 ? (
          <>
            <EmptyState headingLevel={3} title="No confirmed bookings to link" description="Only confirmed flights and hotels can be linked, and each one once." />
            <p className={styles.find}>
              <Link href="/flights">Find a flight</Link> · <Link href="/hotels">Find a hotel</Link>
            </p>
          </>
        ) : (
          <LinkForm id={id} days={trip.days} choices={choices} onLinked={() => linksList.mutate()} />
        )}
      </Card>
      <section aria-labelledby="linked-heading">
        <h2 id="linked-heading" ref={headingRef} tabIndex={-1}>
          Linked bookings
        </h2>
        <LinkedBookings links={links} days={trip.days} flights={flights} hotels={hotels} onUnlink={(link, title) => void unlink(link, title)} />
      </section>
    </div>
  );
}

/** ITN-27: link my confirmed flight and hotel bookings to the days of an itinerary; their price feeds the budget. */
export function BookingsTab({ id }: { id: string }) {
  const { data, error, isLoading, mutate } = useApi<Itinerary>(itineraryPath(id));

  if (error && isMissing(error)) return <ItineraryNotFound />;
  if (!data) {
    if (isLoading) return <Spinner label="Loading itinerary" />;
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  return (
    <>
      <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Itineraries', href: '/itineraries' }, { label: data.title, href: `/itineraries/${id}` }, { label: 'Bookings' }]} />
      <PageHeader title={`Bookings for ${data.title}`} description="Link the flights and hotels you booked to the days of your trip." />
      <ItineraryTabs id={id} current="bookings" />
      <BookingsForTrip id={id} trip={data} />
    </>
  );
}
