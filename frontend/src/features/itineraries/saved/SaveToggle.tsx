'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { SavedItem } from './api';
import styles from './saved.module.css';

interface SaveToggleProps {
  /** What the button is about, for example the hotel name: it goes into the accessible name. */
  subject: string;
  /** The saved item for this card, or undefined if it is not saved yet. */
  saved: SavedItem | undefined;
  /** False while the list of saved items has not loaded, so a saved card is never shown as unsaved. */
  ready: boolean;
  onSave: () => Promise<unknown>;
  onRemove: (item: SavedItem) => Promise<unknown>;
}

/** ITN-25 and ITN-26: "Save to itinerary" on a result card, and "Remove" once it is saved. */
export function SaveToggle({ subject, saved, ready, onSave, onRemove }: SaveToggleProps) {
  const t = useTranslations('saveToggle');
  const [busy, setBusy] = useState(false);

  async function click() {
    setBusy(true);
    try {
      await (saved ? onRemove(saved) : onSave());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.toggle}>
      {saved ? (
        <span className={styles.badge} role="status">
          {t('savedToThisItinerary')}
        </span>
      ) : null}
      <button type="button" className={saved ? 'btn' : 'btn btn-primary'} disabled={!ready || busy} aria-busy={busy} onClick={() => void click()}>
        {saved ? t('removeSubjectFromThisItinerary', { subject }) : t('saveSubjectToThisItinerary', { subject })}
      </button>
    </div>
  );
}
