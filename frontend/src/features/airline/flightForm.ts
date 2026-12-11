export interface FlightFormValues {
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  /** Local time at the departure airport, `YYYY-MM-DDTHH:mm` (what a datetime-local input holds). */
  departureLocalTime: string;
  /** Local time at the arrival airport, same format. */
  arrivalLocalTime: string;
}

export type FlightFormErrors = Partial<Record<keyof FlightFormValues, string>>;

/** The backend rule: 2-3 letters or digits for the airline, then 1-4 digits. It upper-cases the number itself. */
const FLIGHT_NUMBER = /^[A-Z0-9]{2,3}\d{1,4}$/i;

/**
 * FLT-03: catches silly input only (empty, wrong shape, same airport twice). The backend stays the judge, for
 * example whether the arrival is after the departure, which needs both airports' time zones.
 */
export function validateFlight(values: FlightFormValues): FlightFormErrors {
  const errors: FlightFormErrors = {};
  if (!values.flightNumber.trim()) errors.flightNumber = 'Enter the flight number.';
  else if (!FLIGHT_NUMBER.test(values.flightNumber.trim())) {
    errors.flightNumber = 'Use a flight number like MS777: 2-3 letters or digits, then 1-4 digits.';
  }
  if (!values.departureAirport) errors.departureAirport = 'Choose the departure airport.';
  if (!values.arrivalAirport) errors.arrivalAirport = 'Choose the arrival airport.';
  else if (values.arrivalAirport === values.departureAirport) errors.arrivalAirport = 'Choose a different airport from the departure one.';
  if (!values.departureLocalTime) errors.departureLocalTime = 'Enter the departure date and time.';
  else if (!LOCAL_DATE_TIME.test(values.departureLocalTime)) errors.departureLocalTime = FOUR_DIGIT_YEAR;
  if (!values.arrivalLocalTime) errors.arrivalLocalTime = 'Enter the arrival date and time.';
  else if (!LOCAL_DATE_TIME.test(values.arrivalLocalTime)) errors.arrivalLocalTime = FOUR_DIGIT_YEAR;
  return errors;
}

/** What a datetime-local input holds, with a 4-digit year (final test B2: browsers let a 5- or 6-digit year in). */
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
const FOUR_DIGIT_YEAR = 'Enter a real date and time, with a 4-digit year.';

/** Final test B2: the limits for the flight time inputs: from today, and never past a 4-digit year. */
export function flightTimeInputLimits(now = new Date()): { min: string; max: string } {
  const pad = (n: number) => String(n).padStart(2, '0');
  return { min: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T00:00`, max: '9999-12-31T23:59' };
}

/** Milliseconds a zone is ahead of UTC at a given instant. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - instant;
}

/** The UTC instant of a `YYYY-MM-DDTHH:mm` wall-clock time in an IANA zone, or null when it can't be read. */
export function localToUtcMs(local: string, timeZone: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  try {
    // Two passes settle the offset around a daylight-saving change.
    let utc = wall - zoneOffsetMs(wall, timeZone);
    utc = wall - zoneOffsetMs(utc, timeZone);
    return utc;
  } catch {
    return null;
  }
}

export interface FlightTimeSummary {
  /** Arrival minus departure, in whole minutes (may be zero or negative). */
  minutes: number;
  /** Calendar days between the local departure date and the local arrival date (0 = same day, 1 = next day). */
  dayOffset: number;
  /** Set when the times look wrong: not after departure, or longer than 20 hours. */
  warning?: string;
}

const LONGEST_FLIGHT_MINUTES = 20 * 60;

/**
 * Final test B2 / D3: the flight time the two local times give, so a moderator who typed the arrival in the wrong
 * airport's time sees it at once. Null until both times and both zones are known. Never fills in the arrival.
 */
export function summarizeFlightTime(
  departureLocal: string,
  departureZone: string | undefined,
  arrivalLocal: string,
  arrivalZone: string | undefined,
  arrivalAirport = 'the arrival airport',
): FlightTimeSummary | null {
  if (!departureZone || !arrivalZone || !LOCAL_DATE_TIME.test(departureLocal) || !LOCAL_DATE_TIME.test(arrivalLocal)) return null;
  const departure = localToUtcMs(departureLocal, departureZone);
  const arrival = localToUtcMs(arrivalLocal, arrivalZone);
  if (departure === null || arrival === null) return null;
  const minutes = Math.round((arrival - departure) / 60_000);
  const dayOffset = Math.round((Date.UTC(...ymd(arrivalLocal)) - Date.UTC(...ymd(departureLocal))) / 86_400_000);
  const summary: FlightTimeSummary = { minutes, dayOffset };
  if (minutes <= 0) summary.warning = `The arrival is not after the departure. Enter the arrival in ${arrivalAirport}'s local time.`;
  else if (minutes > LONGEST_FLIGHT_MINUTES) summary.warning = `That is over 20 hours. Check that the arrival is in ${arrivalAirport}'s local time.`;
  return summary;
}

function ymd(local: string): [number, number, number] {
  return [Number(local.slice(0, 4)), Number(local.slice(5, 7)) - 1, Number(local.slice(8, 10))];
}

/** "7 h 5 min", "45 min", "-2 h 0 min". */
export function formatFlightMinutes(minutes: number): string {
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  return hours > 0 ? `${sign}${hours} h ${abs % 60} min` : `${sign}${abs} min`;
}

/** "lands same day", "lands +1 day", "lands -1 day". */
export function describeDayOffset(dayOffset: number): string {
  if (dayOffset === 0) return 'lands same day';
  return `lands ${dayOffset > 0 ? '+' : ''}${dayOffset} day${Math.abs(dayOffset) === 1 ? '' : 's'}`;
}

/** Final test B2: "Asia/Dubai (UTC+4)", so each airport's time zone reads clearly next to its time. */
export function zoneLabel(timeZone: string, at = Date.now()): string {
  try {
    const minutes = Math.round(zoneOffsetMs(at, timeZone) / 60_000);
    const sign = minutes < 0 ? '-' : '+';
    const abs = Math.abs(minutes);
    const offset = abs % 60 === 0 ? `${abs / 60}` : `${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
    return `${timeZone} (UTC${sign}${offset})`;
  } catch {
    return timeZone;
  }
}
