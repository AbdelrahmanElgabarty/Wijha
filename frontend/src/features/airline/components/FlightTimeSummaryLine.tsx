'use client';

import { describeDayOffset, formatFlightMinutes, summarizeFlightTime } from '../flightForm';

/**
 * Final test B2 / D3: a live "Flight time: 3 h 20 min · lands same day" line under the two times, with a warning
 * when the arrival is not after the departure or the flight is over 20 hours (usually an arrival typed in the
 * departure airport's time). It only describes: the arrival is never filled in for the moderator.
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
  const summary = summarizeFlightTime(departureLocal, departureZone, arrivalLocal, arrivalZone, arrivalAirport || undefined);
  if (!summary) return null;
  return (
    <div className="field" aria-live="polite">
      <p className="field-hint" data-testid="flight-time-summary">
        <strong>Flight time: {formatFlightMinutes(summary.minutes)}</strong> · {describeDayOffset(summary.dayOffset)}
      </p>
      {summary.warning ? (
        <p className="field-error" role="status">
          {summary.warning}
        </p>
      ) : null}
    </div>
  );
}
