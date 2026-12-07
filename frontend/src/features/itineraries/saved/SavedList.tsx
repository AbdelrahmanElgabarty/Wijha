'use client';

import { Alert } from '@/components/Alert';
import { Card } from '@/components/Card';
import { formatInZone } from '@/lib/formatInZone';
import type { SavedItem, SavedKind } from './api';
import styles from './saved.module.css';

const calendarDate = (date: string) => formatInZone(`${date}T00:00:00.000Z`, 'UTC', { dateOnly: true });

function detailOf(item: SavedItem): string {
  if (item.checkIn && item.checkOut) return `Check-in ${calendarDate(item.checkIn)} · check-out ${calendarDate(item.checkOut)}`;
  if (item.departureAt) return `Departs ${formatInZone(item.departureAt, 'UTC')} UTC`;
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
  const title = kind === 'HOTEL' ? 'Saved hotels' : 'Saved flights';
  const none = kind === 'HOTEL' ? 'No hotels saved yet. Save one from the results below.' : 'No flights saved yet. Save one from the results below.';

  return (
    <Card title={title}>
      {failed ? (
        <Alert variant="error" onRetry={onRetry}>
          The saved list could not be loaded.
        </Alert>
      ) : items === null ? (
        <p className="field-hint">Loading…</p>
      ) : items.length === 0 ? (
        <p className="field-hint">{none}</p>
      ) : (
        <ul className={styles.list} aria-label={title}>
          {items.map((item) => (
            <li key={item.id} className={styles.row}>
              <div>
                <strong>{item.name}</strong>
                <p className={styles.detail}>{detailOf(item)}</p>
              </div>
              <button type="button" className="btn" onClick={() => void onRemove(item)}>
                Remove<span className="visually-hidden"> {item.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
