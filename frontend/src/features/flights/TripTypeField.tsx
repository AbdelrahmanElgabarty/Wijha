'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';
import styles from './tripType.module.css';
import type { TripType } from './tripType';

/**
 * FLT-12 / ITN-26, live-test row 10: the one "Round trip / One way" choice, shared by the main flight search
 * and the itinerary Flights tab, so both start the same way (no more "leave the return date empty" hint).
 */
export function TripTypeField({ value, onChange }: { value: TripType; onChange: (value: TripType) => void }) {
  const t = useTranslations('tripTypeField');
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className="field-label">{t('trip')}</legend>
      <div className={styles.options}>
        <label className={styles.option}>
          <input type="radio" name={name} value="ROUND_TRIP" checked={value === 'ROUND_TRIP'} onChange={() => onChange('ROUND_TRIP')} />
          {t('roundTrip')}
        </label>
        <label className={styles.option}>
          <input type="radio" name={name} value="ONE_WAY" checked={value === 'ONE_WAY'} onChange={() => onChange('ONE_WAY')} />
          {t('oneWay')}
        </label>
      </div>
    </fieldset>
  );
}
