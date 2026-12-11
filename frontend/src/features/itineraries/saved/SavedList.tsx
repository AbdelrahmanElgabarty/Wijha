'use client';

import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Alert } from '@/components/Alert';
import { Card } from '@/components/Card';
import { formatInZone } from '@/lib/formatInZone';
import type { SavedItem, SavedKind } from './api';
import styles from './saved.module.css';

const calendarDate = (date: string) => formatInZone(`${date}T00:00:00.000Z`, 'UTC', { dateOnly: true });

function detailOf(item: SavedItem): string {
  if (item.checkIn && item.checkOut) return `Check-in ${calendarDate(item.checkIn)} · check-out ${calendarDate(item.checkOut)}`;
  if (item.departureAt) {
    // In the departure airport's own clock, as on the flight cards. Flights saved before the zone was kept: UTC.
    return item.departureTimeZone
      ? `Departs ${formatInZone(item.departureAt, item.departureTimeZone, { showZone: true })}`
      : `Departs ${formatInZone(item.departureAt, 'UTC')} UTC`;
  }
  return '';
}

interface SavedListProps {
  kind: SavedKind;
  items: SavedItem[] | null;
  failed: boolean;
  onRetry: () => void;
  onRemove: (item: SavedItem) => Promise<unknown>;
}

/** ITN-25 and ITN-26: what is saved to the itinerary so far, each with a remove button. */
export function SavedList({ kind, items, failed, onRetry, onRemove }: SavedListProps) {
  const p = usePhrase();
  const t = useTranslations('savedList');
  const title = kind === 'HOTEL' ? t('savedHotels') : t('savedFlights');
  const none = kind === 'HOTEL' ? t('noHotelsSavedYetSaveOne') : t('noFlightsSavedYetSaveOne');
  // The ids being removed: a second press while the first is on its way would answer "not found". The ref also
  // stops two presses in the same tick, before the disabled button is drawn.
  const pending = useRef(new Set<string>());
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());

  async function remove(item: SavedItem) {
    if (pending.current.has(item.id)) return;
    pending.current.add(item.id);
    setRemoving(new Set(pending.current));
    try {
      await onRemove(item);
    } finally {
      pending.current.delete(item.id);
      setRemoving(new Set(pending.current));
    }
  }

  return (
    <Card title={title}>
      {failed ? (
        <Alert variant="error" onRetry={onRetry}>
          {t('theSavedListCouldNotBe')}
        </Alert>
      ) : items === null ? (
        <p className="field-hint">{t('loading')}</p>
      ) : items.length === 0 ? (
        <p className="field-hint">{none}</p>
      ) : (
        <ul className={styles.list} aria-label={title}>
          {items.map((item) => (
            <li key={item.id} className={styles.row}>
              <div>
                <strong>{item.name}</strong>
                <p className={styles.detail}>{p(detailOf(item))}</p>
              </div>
              <button type="button" className="btn" disabled={removing.has(item.id)} aria-busy={removing.has(item.id)} onClick={() => void remove(item)}>
                {t('remove')}<span className="visually-hidden"> {item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
