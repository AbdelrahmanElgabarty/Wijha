'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { availableHotelRoomsKey, createHotelBooking, type AvailableHotelRoom } from '@/api/hotels';
import { usePaginated } from '@/api/usePaginated';
import { withQuery, type Page } from '@/api/types';
import { Alert } from '@/components/Alert';
import { useAuth } from '@/components/AuthProvider';
import { EmptyState } from '@/components/EmptyState';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { bookingStatusPath } from '@/lib/checkout';
import { formatMoney } from '@/lib/formatMoney';
import { isEmailNotVerified, VerifyEmailWarning } from '@/features/account/VerifyEmailWarning';
import { guestLimitText, roomTitle } from './hotelDetails';
import { PartlyFreeRooms } from './PartlyFreeRooms';
import styles from './hotel-details.module.css';

interface RoomOccupants {
  adults: number;
  children: number;
}

interface SelectedRoom extends RoomOccupants {
  totalCents: number;
  currency: string;
  /** Shown on the Checkout summary. */
  title: string;
}

type RoomField = keyof RoomOccupants | 'roomId';

function isIndexedRoomField(field: string): boolean {
  return /^rooms(?:\.\d+|\[\d+\])\.(?:roomId|adults|children)$/.test(field);
}

function indexedRoomFieldError(
  fieldErrors: Record<string, string>,
  index: number,
  field: RoomField,
): string | undefined {
  return fieldErrors[`rooms.${index}.${field}`] ?? fieldErrors[`rooms[${index}].${field}`];
}

export function HotelRoomSelection({
  hotelId,
  checkIn,
  checkOut,
  initialRooms,
  onFieldErrors,
  mode = 'booking',
}: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  initialRooms?: Page<AvailableHotelRoom>;
  mode?: 'preview' | 'booking';
  /** Booking 400s name the field that failed; the page shows the date ones under the date inputs. */
  onFieldErrors?: (errors: Record<string, string>) => void;
}) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelRoomSelection');
  const router = useRouter();
  const list = usePaginated<AvailableHotelRoom>(
    availableHotelRoomsKey(hotelId),
    { checkIn, checkOut },
    initialRooms,
  );
  const [selected, setSelected] = useState<Record<string, SelectedRoom>>({});
  const [bookingError, setBookingError] = useState<ReturnType<typeof toFriendlyError>>();
  const [isBooking, setIsBooking] = useState(false);
  /** Payment flow: the summary-only Checkout step. Its Checkout button starts the hold and opens the reservation. */
  const [reviewing, setReviewing] = useState(false);
  const { user } = useAuth();
  // ACC-02: say it before the form is filled in; the 403 below covers a session that is not up to date yet.
  const [serverUnverified, setServerUnverified] = useState(false);
  const unverified = mode === 'booking' && (user?.emailVerified === false || serverUnverified);
  const selectedRooms = Object.entries(selected);
  const selectedAdults = selectedRooms.reduce((total, [, occupants]) => total + occupants.adults, 0);
  const selectedChildren = selectedRooms.reduce((total, [, occupants]) => total + occupants.children, 0);
  const selectedTotalCents = selectedRooms.reduce((total, [, room]) => total + room.totalCents, 0);
  const selectedCurrency = selectedRooms[0]?.[1].currency;
  const nonDateFieldErrors = Object.entries(bookingError?.fieldErrors ?? {})
    .filter(([field]) => field !== 'checkIn' && field !== 'checkOut' && !isIndexedRoomField(field));
  const canBook =
    selectedRooms.length > 0 &&
    selectedAdults > 0 &&
    selectedRooms.every(([, occupants]) => occupants.adults + occupants.children > 0);

  function clearBookingError() {
    setBookingError(undefined);
    onFieldErrors?.({});
  }

  function toggleRoom(room: AvailableHotelRoom, checked: boolean) {
    clearBookingError();
    setSelected((current) => {
      if (!checked) {
        const next = { ...current };
        delete next[room.roomId];
        return next;
      }
      return {
        ...current,
        [room.roomId]: {
          adults: 1,
          children: 0,
          totalCents: room.totalCents,
          currency: room.currency,
          title: roomTitle(room),
        },
      };
    });
  }

  function setOccupants(room: AvailableHotelRoom, field: keyof RoomOccupants, value: number) {
    if (!Number.isInteger(value) || value < 0 || value > room.maxOccupancy) return;
    clearBookingError();
    setSelected((current) => {
      const currentOccupants = current[room.roomId];
      if (!currentOccupants) return current;
      const next = { ...currentOccupants, [field]: value };
      if (next.adults + next.children > room.maxOccupancy) return current;
      return { ...current, [room.roomId]: next };
    });
  }

  async function bookSelectedRooms() {
    if (!canBook) return;
    setIsBooking(true);
    setBookingError(undefined);
    onFieldErrors?.({});
    try {
      const booking = await createHotelBooking({
        checkIn,
        checkOut,
        rooms: selectedRooms.map(([roomId, occupants]) => ({
          roomId,
          adults: occupants.adults,
          children: occupants.children,
        })),
      });
      router.push(bookingStatusPath('hotel', booking.id));
    } catch (error) {
      if (isEmailNotVerified(error)) {
        setServerUnverified(true);
        setReviewing(false);
        return;
      }
      const friendly = toFriendlyError(error);
      setBookingError(friendly);
      onFieldErrors?.(friendly.fieldErrors);
      if (friendly.status === 409) void list.revalidate();
      // A room or date problem is fixed on the selection, so go back to it with the error shown there.
      if (friendly.status !== 409 && Object.keys(friendly.fieldErrors).length > 0) setReviewing(false);
    } finally {
      setIsBooking(false);
    }
  }

  if (list.error && !list.data) {
    const friendly = toFriendlyError(list.error);
    return (
      <Alert
        variant="error"
        title={t('weCouldntLoadTheAvailableRooms')}
        hint={friendly.hint}
        onRetry={friendly.retryable ? () => void list.revalidate() : undefined}
      >
        {friendly.message}
      </Alert>
    );
  }

  if (!list.data && list.isLoading) {
    return (
      <div className={styles.roomGrid} aria-busy="true" aria-label={t('availableRooms')}>
        <Skeleton lines={4} />
        <Skeleton lines={4} />
      </div>
    );
  }

  if (!list.data) return null;

  if (mode === 'booking' && reviewing && selectedRooms.length > 0) {
    return (
      <section className={`card ${styles.bookingPanel}`} aria-labelledby="hotel-checkout-title">
        <h2 id="hotel-checkout-title">{p('Checkout')}</h2>
        <p>
          {p('Stay:')} <time dateTime={checkIn}>{checkIn}</time> – <time dateTime={checkOut}>{checkOut}</time>
        </p>
        <ul>
          {selectedRooms.map(([roomId, room]) => (
            <li key={roomId}>
              <strong>{room.title}</strong> ·{' '}
              {p(`${room.adults} ${room.adults === 1 ? 'adult' : 'adults'}, ${room.children} ${room.children === 1 ? 'child' : 'children'}`)} ·{' '}
              {formatMoney(room.totalCents, room.currency)}
            </li>
          ))}
        </ul>
        {selectedCurrency ? (
          <p>
            {p('Total for stay:')} <strong>{formatMoney(selectedTotalCents, selectedCurrency)}</strong>
          </p>
        ) : null}
        <p className={styles.formHint}>
          {p(
            'Checkout holds these rooms for 10 minutes and opens your reservation, where you pay before the countdown ends. Nothing is charged until you pay there.',
          )}
        </p>
        {bookingError ? (
          <Alert variant="error" title={p('We couldn’t start your booking')} hint={bookingError.hint}>
            {bookingError.message}
          </Alert>
        ) : null}
        <div className="form-actions checkout-actions">
          <button type="button" className="btn" disabled={isBooking} onClick={() => setReviewing(false)}>
            {p('Back')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canBook || isBooking || unverified}
            aria-busy={isBooking || undefined}
            onClick={() => void bookSelectedRooms()}
          >
            {isBooking ? <Spinner size="sm" label={p('Holding your rooms…')} /> : null} {p('Checkout')}
          </button>
        </div>
      </section>
    );
  }

  const partlyFree = <PartlyFreeRooms hotelId={hotelId} checkIn={checkIn} checkOut={checkOut} mode={mode} />;

  if (list.data.total === 0) {
    return (
      <div className={styles.roomSelection}>
        <EmptyState
          title={t('noRoomsAreFreeForThese')}
          description={t('tryDifferentDatesOrCheckBack')}
        />
        {partlyFree}
      </div>
    );
  }

  return (
    <div className={styles.roomSelection}>
      {unverified ? <VerifyEmailWarning email={user?.email} reason={t('roomsCanOnlyBeHeldFor')} /> : null}
      {list.error ? (
        <Alert
          variant="error"
          title={t('theseRoomsMayBeOutOf')}
          hint={toFriendlyError(list.error).hint}
          onRetry={toFriendlyError(list.error).retryable ? () => void list.revalidate() : undefined}
        >
          {toFriendlyError(list.error).message}
        </Alert>
      ) : null}

      <div className={styles.roomGrid}>
        {list.items.map((room) => {
          const occupants = selected[room.roomId];
          const selectionIndex = selectedRooms.findIndex(([roomId]) => roomId === room.roomId);
          const roomErrors = selectionIndex < 0 ? {} : bookingError?.fieldErrors ?? {};
          const roomIdError = selectionIndex < 0 ? undefined : indexedRoomFieldError(roomErrors, selectionIndex, 'roomId');
          const adultsError = selectionIndex < 0 ? undefined : indexedRoomFieldError(roomErrors, selectionIndex, 'adults');
          const childrenError = selectionIndex < 0 ? undefined : indexedRoomFieldError(roomErrors, selectionIndex, 'children');
          return (
            <article className={`card ${styles.roomCard}`} key={room.roomId}>
              <div className={styles.roomHeading}>
                <div>
                  <h3>{roomTitle(room)}</h3>
                  <p className={styles.muted}>
                    {p(`${room.beds} ${room.beds === 1 ? 'bed' : 'beds'}`)} · {p(guestLimitText(room.maxOccupancy))}
                  </p>
                </div>
                {mode === 'booking' ? (
                  <label className={styles.roomCheckbox}>
                    <input
                      type="checkbox"
                      checked={Boolean(occupants)}
                      onChange={(event) => toggleRoom(room, event.currentTarget.checked)}
                      aria-label={t('selectRoomName', { name: room.name })}
                      aria-invalid={roomIdError ? true : undefined}
                      aria-describedby={roomIdError ? `room-${room.roomId}-error` : undefined}
                      disabled={isBooking}
                    />
                    <span>{t('select')}</span>
                  </label>
                ) : null}
                {roomIdError ? (
                  <p id={`room-${room.roomId}-error`} className="field-error" role="alert">{roomIdError}</p>
                ) : null}
              </div>

              <dl className={styles.roomPrices}>
                <div>
                  <dt>{t('perNight')}</dt>
                  <dd>{formatMoney(room.pricePerNightCents, room.currency)}</dd>
                </div>
                <div>
                  <dt>{t('totalForNightsNights', { nights: room.nights })}</dt>
                  <dd>{formatMoney(room.totalCents, room.currency)}</dd>
                </div>
              </dl>

              {mode === 'booking' && occupants ? (
                <div className={styles.occupants}>
                  <label>
                    {t('adultsInRoomName', { name: room.name })}
                    <select
                      value={occupants.adults}
                      onChange={(event) => setOccupants(room, 'adults', Number(event.currentTarget.value))}
                      disabled={isBooking}
                      aria-invalid={adultsError ? true : undefined}
                      aria-describedby={adultsError ? `room-${room.roomId}-adults-error` : undefined}
                    >
                      {Array.from({ length: room.maxOccupancy - occupants.children + 1 }, (_, index) => (
                        <option value={index} key={index}>{index}</option>
                      ))}
                    </select>
                    {adultsError ? (
                      <p id={`room-${room.roomId}-adults-error`} className="field-error" role="alert">{adultsError}</p>
                    ) : null}
                  </label>
                  <label>
                    {t('childrenAges017InRoom', { name: room.name })}
                    <select
                      value={occupants.children}
                      onChange={(event) => setOccupants(room, 'children', Number(event.currentTarget.value))}
                      disabled={isBooking}
                      aria-invalid={childrenError ? true : undefined}
                      aria-describedby={childrenError ? `room-${room.roomId}-children-error` : undefined}
                    >
                      {Array.from({ length: room.maxOccupancy - occupants.adults + 1 }, (_, index) => (
                        <option value={index} key={index}>{index}</option>
                      ))}
                    </select>
                    {childrenError ? (
                      <p id={`room-${room.roomId}-children-error`} className="field-error" role="alert">{childrenError}</p>
                    ) : null}
                  </label>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>

      {list.data.totalPages > 1 ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}

      {partlyFree}

      {mode === 'preview' ? (
        <section className={`card ${styles.bookingPanel}`}>
          <p>{t('chooseRoomsAndAssignGuestsFor')}</p>
          <Link
            className="btn btn-primary"
            href={withQuery(`/hotels/${encodeURIComponent(hotelId)}/book`, { checkIn, checkOut })}
          >
            {t('chooseRoomsAndGuests')}
          </Link>
        </section>
      ) : null}

      {mode === 'booking' && selectedRooms.length > 0 ? (
        <section className={`card ${styles.bookingPanel}`} aria-labelledby="selected-rooms-title">
          <h3 id="selected-rooms-title">{t('yourRoomSelection')}</h3>
          <p>
            {p(`${selectedRooms.length} ${selectedRooms.length === 1 ? 'room' : 'rooms'}`)} · {p(`${selectedAdults} ${selectedAdults === 1 ? 'adult' : 'adults'}`)} ·{' '}
            {p(`${selectedChildren} ${selectedChildren === 1 ? 'child' : 'children'}`)}
          </p>
          {selectedCurrency ? (
            <p>{t('totalForStay')} <strong>{formatMoney(selectedTotalCents, selectedCurrency)}</strong></p>
          ) : null}
          {!canBook ? <p className={styles.formHint}>{p('Assign at least one guest to each room and include an adult.')}</p> : null}
          <p className={styles.formHint}>{p('Next you see a summary. Checkout there starts a 10-minute hold on all selected rooms.')}</p>
          {bookingError && nonDateFieldErrors.length > 0 ? (
            <Alert variant="error" title={t('weCouldntStartYourBooking')} hint={bookingError.hint}>
              <p>{bookingError.message}</p>
              <ul>
                {nonDateFieldErrors.map(([field, message]) => <li key={field}>{message}</li>)}
              </ul>
            </Alert>
          ) : null}
          {bookingError && Object.keys(bookingError.fieldErrors).length === 0 ? (
            <Alert
              variant="error"
              title={t('weCouldntStartYourBooking')}
              hint={bookingError.hint}
              onRetry={bookingError.retryable ? () => void bookSelectedRooms() : undefined}
            >
              {bookingError.message}
            </Alert>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canBook || unverified}
            onClick={() => {
              clearBookingError();
              setReviewing(true);
            }}
          >
            {p('Continue to checkout')}
          </button>
        </section>
      ) : null}
    </div>
  );
}
