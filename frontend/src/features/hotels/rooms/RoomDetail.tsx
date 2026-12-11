'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  addAvailability, blockDates, changeAvailability, deleteRoom, roomKey, setRoomOnSale, updateRoom,
  type DateRange, type RoomDetails,
} from '@/api/rooms';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { useConfirm } from '@/components/ConfirmProvider';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { DateRangeForm } from './DateRangeForm';
import { RoomForm } from './RoomForm';
import { formToRoom, roomToForm } from './roomFormRules';
import { useModeratorHotelId } from './useModeratorHotelId';
import styles from './rooms.module.css';

/** "2027-03-01" as "1 Mar 2027". Date-only values have no time zone, so they are read as UTC and shown as UTC. */
const day = (date: string) => formatInZone(`${date}T00:00:00.000Z`, 'UTC', { dateOnly: true });

/** HTL-03..06: one room of my hotel: edit it, set when it can be booked, block dates, take it off sale or delete it. */
export function RoomDetail({ roomId }: { roomId: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('roomDetail');
  const { hotelId, loading } = useModeratorHotelId();
  const { data: room, error, isLoading, mutate } = useApi<RoomDetails>(hotelId ? roomKey(hotelId, roomId) : null);

  let content;
  if (!hotelId) {
    content = loading ? <Skeleton lines={6} />
      : <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>;
  } else if (error?.statusCode === 404) {
    content = <EmptyState title={t('roomNotFound')} description={t('itMayHaveBeenDeletedOr')}
      action={{ label: t('backToRooms'), href: '/hotel/rooms' }} />;
  } else if (error) {
    const friendly = toFriendlyError(error);
    content = <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>{friendly.message}</Alert>;
  } else if (isLoading || !room) {
    content = <Skeleton lines={6} />;
  } else {
    content = <RoomSections hotelId={hotelId} room={room} reload={async () => { await mutate(); }} />;
  }

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('rooms'), href: '/hotel/rooms' }, { label: room ? t('roomName', { name: room.name }) : t('room') }]} />
      <PageHeader title={room ? t('roomName', { name: room.name }) : t('room')}
        description={room ? t('typeAmountPerNightValue', { type: room.type, amount: formatMoney(room.pricePerNightCents, room.currency), value: room.isActive ? t('onSale') : t('offSale') }) : undefined} />
      {content}
    </>
  );
}

function RoomSections({ hotelId, room, reload }: { hotelId: string; room: RoomDetails; reload: () => Promise<void> }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('roomDetail');
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [editingRangeId, setEditingRangeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ message: string; offerOffSale: boolean } | null>(null);

  async function saveDetails(values: Parameters<typeof formToRoom>[0]) {
    const { beds, maxOccupancy, pricePerNightCents } = formToRoom(values);
    await updateRoom(hotelId, room.id, { beds, maxOccupancy, pricePerNightCents });
    await reload();
    toast.success(t('roomSavedExistingBookingsKeepThe'));
  }

  async function addRange(range: DateRange) {
    await addAvailability(hotelId, room.id, range);
    await reload();
    toast.success(t('roomCanBeBookedFromStartdate', { startDate: day(range.startDate), endDate: day(range.endDate) }));
  }

  async function changeRange(rangeId: string, range: DateRange) {
    await changeAvailability(hotelId, room.id, rangeId, range);
    setEditingRangeId(null);
    await reload();
    toast.success(t('datesChanged'));
  }

  async function block(range: DateRange) {
    await blockDates(hotelId, room.id, range);
    await reload();
    toast.success(t('blockedFromStartdateUntilEnddate', { startDate: day(range.startDate), endDate: day(range.endDate) }));
  }

  async function switchSale(onSale: boolean) {
    if (!onSale && !(await confirm({
      title: t('takeRoomNameOffSale', { name: room.name }),
      message: t('guestsWillNotFindOrBook'),
      confirmLabel: t('takeOffSale'),
    }))) return;
    setBusy(true);
    setProblem(null);
    try {
      await setRoomOnSale(hotelId, room.id, onSale);
      await reload();
      toast.success(onSale ? t('roomIsBackOnSale') : t('roomTakenOffSale'));
    } catch (error) {
      setProblem({
        message: error instanceof ApiError && error.statusCode === 409
          ? t('thisRoomHasABookingOr')
          : toFriendlyError(error).message,
        offerOffSale: false,
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirm({
      title: t('deleteRoomName', { name: room.name }),
      message: t('theRoomAndItsDatesAre'),
      confirmLabel: t('deleteRoom'),
      destructive: true,
    }))) return;
    setBusy(true);
    setProblem(null);
    try {
      await deleteRoom(hotelId, room.id);
      toast.success(t('roomNameDeleted', { name: room.name }));
      router.replace('/hotel/rooms');
    } catch (error) {
      // HTL-06: a room that was ever reserved cannot be deleted; taking it off sale is the alternative.
      setProblem(error instanceof ApiError && error.statusCode === 409
        ? { message: t('thisRoomHasBookingsSoIt'), offerOffSale: room.isActive }
        : { message: toFriendlyError(error).message, offerOffSale: false });
      setBusy(false);
    }
  }

  return (
    <>
      <section className={styles.section}>
        <Card title={t('roomDetails')}>
          <RoomForm key={room.updatedAt} defaultValues={roomToForm(room)} editing submitLabel={t('saveChanges')}
            currency={room.currency} onSave={saveDetails} />
        </Card>
      </section>

      <section className={styles.section}>
        <Card title={t('whenItCanBeBooked')}>
          <p className={styles.muted}>{t('guestsCanBookTheNightsFrom')}</p>
          {room.availability.length === 0 ? (
            <p>{t('noDatesYetGuestsCannotBook')}</p>
          ) : (
            <ul className={styles.ranges} aria-label={t('bookableDates')}>
              {room.availability.map((range) => (
                <li key={range.id} className={styles.range}>
                  {editingRangeId === range.id ? (
                    <DateRangeForm submitLabel={t('saveDates')} startLabel={t('from')} endLabel={t('checkOutDay')} endHint={t('theLastNightIsTheDay')}
                      conflictMessage={t('theseDatesOverlapAnotherRangeOr')}
                      defaultValues={{ startDate: range.startDate, endDate: range.endDate }}
                      onSave={(next) => changeRange(range.id, next)} onCancel={() => setEditingRangeId(null)} />
                  ) : (
                    <>
                      <span>{t('dateRange', { from: day(range.startDate), to: day(range.endDate) })} <span className={styles.muted}>{t('checkOut')}</span></span>
                      <button type="button" className="btn" onClick={() => setEditingRangeId(range.id)}
                        aria-label={t('changeDatesStartdateToEnddate', { startDate: day(range.startDate), endDate: day(range.endDate) })}>{t('change')}</button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
          <h3>{t('addDates')}</h3>
          <DateRangeForm submitLabel={t('addDates')} startLabel={t('from')} endLabel={t('checkOutDay')} endHint={t('theLastNightIsTheDay')}
            conflictMessage={t('theseDatesOverlapDatesTheRoom')} onSave={addRange} />
        </Card>
      </section>

      <section className={styles.section}>
        <Card title={t('blockedDates')}>
          <p className={styles.muted}>{t('blockedNightsCannotBeBookedEven')}</p>
          {room.blockedRanges.length === 0 ? <p>{t('noBlockedDates')}</p> : (
            <ul className={styles.ranges} aria-label={t('blockedDates')}>
              {room.blockedRanges.map((range) => (
                <li key={range.id} className={styles.range}>
                  {t('dateRange', { from: day(range.startDate), to: day(range.endDate) })} <span className={styles.muted}>{t('bookableAgain')}</span>
                </li>
              ))}
            </ul>
          )}
          <h3>{t('blockDates')}</h3>
          <DateRangeForm submitLabel={t('blockDates')} startLabel={t('firstBlockedNight')} endLabel={t('bookableAgainOn')} endHint={t('thisDayIsNotBlocked')}
            conflictMessage={t('thereIsABookingAPayment')} onSave={block} />
        </Card>
      </section>

      <section className={styles.section}>
        <Card title={t('saleAndDeletion')}>
          {problem ? (
            <Alert variant="error" title={t('thatDidNotWork')}>
              {problem.message}
              {problem.offerOffSale ? (
                <> <button type="button" className="btn" disabled={busy} onClick={() => void switchSale(false)}>{t('takeOffSale')}</button></>
              ) : null}
            </Alert>
          ) : null}
          <p>{t('thisRoomIs')} <strong>{room.isActive ? t('onSale2') : t('offSale2')}</strong>.</p>
          <div className={styles.actions}>
            <button type="button" className="btn" disabled={busy} onClick={() => void switchSale(!room.isActive)}>
              {room.isActive ? t('takeOffSale') : t('putBackOnSale')}
            </button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove()}>{t('deleteRoom')}</button>
          </div>
        </Card>
      </section>
    </>
  );
}
