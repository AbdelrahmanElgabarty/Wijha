'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { DataTable, type TableColumn } from '@/components/DataTable';
import { useApi } from '@/api/useApi';
import { formatMoney } from '@/lib/formatMoney';
import { cabinsKey, type Cabin, type CabinPage } from '../api';
import { CABIN_LABELS } from '../cabinForm';
import { CabinForm } from './CabinForm';

/** FLT-04: the cabins of one flight, with add and edit. Read only once the flight is no longer scheduled. */
export function CabinsPanel({ flightId, currency, editable }: { flightId: string; currency: string; editable: boolean }) {
  const p = usePhrase();
  const t = useTranslations('cabinsPanel');
  const list = useApi<CabinPage>(cabinsKey(flightId));
  const [mode, setMode] = useState<'list' | 'add' | { edit: Cabin }>('list');
  const cabins = list.data?.items ?? [];

  const done = () => {
    setMode('list');
    void list.mutate();
  };

  const columns: TableColumn<Cabin>[] = [
    { id: 'class', header: t('class'), cell: (c) => p(CABIN_LABELS[c.cabinClass]) },
    { id: 'seats', header: t('seats'), cell: (c) => t('totalseatsBookedseatsBookedHeldseatsHeldAvailableseats', { totalSeats: c.totalSeats, bookedSeats: c.bookedSeats, heldSeats: c.heldSeats, availableSeats: c.availableSeats }) },
    { id: 'price', header: t('price'), cell: (c) => formatMoney(c.priceCents, c.currency) },
    { id: 'bags', header: t('bags'), cell: (c) => t('freebagsFreeUpToMaxbagweightkgKg', { freeBags: c.freeBags, maxBagWeightKg: c.maxBagWeightKg }) },
    ...(editable
      ? [{ id: 'actions', header: t('actions'), cell: (c: Cabin) => <button type="button" className="btn" onClick={() => setMode({ edit: c })} aria-label={t('editCabinLabelsCabin', { CABIN_LABELS: p(CABIN_LABELS[c.cabinClass]) })}>{t('edit')}</button> }]
      : []),
  ];

  if (mode !== 'list') {
    return <CabinForm flightId={flightId} cabin={mode === 'add' ? undefined : mode.edit} takenClasses={cabins.map((c) => c.cabinClass)} currency={currency} onDone={done} onCancel={() => setMode('list')} />;
  }
  return (
    <>
      <DataTable caption={t('seatsPricesAndBagsPerCabin')} columns={columns} rows={cabins} rowKey={(c) => c.id} isLoading={list.isLoading} error={list.error} emptyTitle={t('noCabinsYetAddOneSo')} onRetry={() => void list.mutate()} />
      {editable && cabins.length < 4 && !list.isLoading && !list.error ? (
        <button type="button" className="btn btn-primary" onClick={() => setMode('add')}>
          {t('addACabin')}
        </button>
      ) : null}
    </>
  );
}
