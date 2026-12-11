'use client';

import { useTranslations } from 'next-intl';
import { flightMinutesParts, summarizeFlightTime } from '../flightForm';

/**
 * Final test B2 / D3: a live "Flight time: 3 h 20 min · lands same day" line under the two times, with a warning
 * when the arrival is not after the departure or the flight is over 20 hours (usually an arrival typed in the
 * departure airport's time). It only describes: the arrival is never filled in for the moderator. Text in en.json.
 */
export function FlightTimeSummaryLine({
  departureLocal,
  departureZone,
  arrivalLocal,
  arrivalZone,
  arrivalAirport,
}: {
  departureLocal: string;
  departureZone: string | undefined;
  arrivalLocal: string;
  arrivalZone: string | undefined;
  arrivalAirport: string;
}) {
  const t = useTranslations('airlineFlights');
  const summary = summarizeFlightTime(departureLocal, departureZone, arrivalLocal, arrivalZone);
  if (!summary) return null;
  const { sign, hours, minutes } = flightMinutesParts(summary.minutes);
  const duration = sign + (hours > 0 ? t('durationHours', { hours, minutes }) : t('durationMinutes', { minutes }));
  const lands = summary.dayOffset === 0
    ? t('landsSameDay')
    : t('landsDayOffset', { sign: summary.dayOffset > 0 ? '+' : '-', days: Math.abs(summary.dayOffset) });
  const airport = arrivalAirport || t('theArrivalAirport');
  return (
    <div className="field" aria-live="polite">
      <p className="field-hint" data-testid="flight-time-summary">
        <strong>{t('flightTime', { duration })}</strong> · {lands}
      </p>
      {summary.warning ? (
        <p className="field-error" role="status">
          {summary.warning === 'NOT_AFTER' ? t('warningNotAfter', { airport }) : t('warningTooLong', { airport })}
        </p>
      ) : null}
    </div>
  );
}
