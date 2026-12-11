'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { createRoom, roomHref, roomsPath, type Room } from '@/api/rooms';
import { usePaginated } from '@/api/usePaginated';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Skeleton } from '@/components/Skeleton';
import { useToast } from '@/components/ToastProvider';
import { formatMoney } from '@/lib/formatMoney';
import { RoomForm } from './RoomForm';
import { EMPTY_ROOM, formToRoom } from './roomFormRules';
import { useModeratorHotelId } from './useModeratorHotelId';
import styles from './rooms.module.css';

const columns: TableColumn<Room>[] = [
  { id: 'name', header: 'Room', cell: (room) => <Link href={roomHref(room.id)}>{room.name}</Link> },
  { id: 'type', header: 'Type', cell: (room) => room.type },
  { id: 'beds', header: 'Beds', cell: (room) => room.beds },
  { id: 'guests', header: 'Max guests', cell: (room) => room.maxOccupancy },
  { id: 'price', header: 'Price per night', cell: (room) => formatMoney(room.pricePerNightCents, room.currency) },
  { id: 'sale', header: 'Status', cell: (room) => (room.isActive ? 'On sale' : 'Off sale') },
];

/** HTL-03: the rooms of my hotel, and a form to add one. Opening a room manages its availability, blocks and deletion. */
export function RoomsList() {
  const t = useTranslations('roomsList');
  const router = useRouter();
  const toast = useToast();
  const { hotelId, loading } = useModeratorHotelId();
  const list = usePaginated<Room>(hotelId ? roomsPath(hotelId) : null);
  const [adding, setAdding] = useState(false);

  async function add(values: Parameters<typeof formToRoom>[0]) {
    if (!hotelId) return;
    const room = await createRoom(hotelId, formToRoom(values));
    toast.success(t('roomNameAddedNowSetWhen', { name: room.name }));
    await list.revalidate();
    router.push(roomHref(room.id));
  }

  let content;
  if (!hotelId) {
    content = loading ? <Skeleton lines={4} />
      : <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>;
  } else if (list.data && list.data.total === 0 && !list.error) {
    content = adding ? null : (
      <EmptyState icon="🛏️" title={t('noRoomsYet')} description={t('addYourFirstRoomThenSet')}
        action={{ label: t('addRoom'), onClick: () => setAdding(true) }} />
    );
  } else {
    content = (
      <>
        <DataTable caption={t('rooms')} columns={columns} rows={list.items} rowKey={(room) => room.id}
          isLoading={list.isLoading} error={list.error} onRetry={() => void list.revalidate()} emptyTitle={t('noRoomsOnThisPage')} />
        {list.data && !list.error ? <Pagination {...list.data} onPageChange={list.setPage} /> : null}
      </>
    );
  }

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('rooms') }]} />
      <PageHeader title={t('rooms')} description={t('addRoomsAndOpenOneTo')}
        action={hotelId && !adding ? <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>{t('addRoom')}</button> : undefined} />
      {adding ? (
        <div className={styles.addRoom}>
          <Card title={t('addARoom')}>
            <RoomForm defaultValues={EMPTY_ROOM} submitLabel={t('addRoom')} currency={list.items[0]?.currency}
              onSave={add} onCancel={() => setAdding(false)} />
          </Card>
        </div>
      ) : null}
      {content}
    </>
  );
}
