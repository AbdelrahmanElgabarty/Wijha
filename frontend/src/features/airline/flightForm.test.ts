import { describe, expect, it } from 'vitest';
import { validateFlight, type FlightFormValues } from './flightForm';

const valid: FlightFormValues = {
  flightNumber: 'MS777',
  departureAirport: 'CAI',
  arrivalAirport: 'JFK',
  departureLocalTime: '2026-12-01T14:30',
  arrivalLocalTime: '2026-12-01T19:45',
};

describe('validateFlight (FLT-03)', () => {
  it('accepts a complete flight', () => {
    expect(validateFlight(valid)).toEqual({});
  });

  it('asks for every empty field', () => {
    const empty = { flightNumber: '', departureAirport: '', arrivalAirport: '', departureLocalTime: '', arrivalLocalTime: '' };
    expect(Object.keys(validateFlight(empty)).sort()).toEqual(Object.keys(empty).sort());
  });

  it.each(['M', 'MS', 'MS123456', 'ms 777', 'MS-777'])('rejects the flight number %s', (flightNumber) => {
    expect(validateFlight({ ...valid, flightNumber }).flightNumber).toMatch(/flight number/i);
  });

  it('accepts the flight number in lower case, since the backend upper-cases it', () => {
    expect(validateFlight({ ...valid, flightNumber: 'ms777' })).toEqual({});
  });

  it('rejects the same airport twice', () => {
    expect(validateFlight({ ...valid, arrivalAirport: 'CAI' }).arrivalAirport).toMatch(/different/i);
  });
});

describe('final test B2: flight time line and 4-digit years', () => {
  it('refuses a year with more than 4 digits', async () => {
    const { validateFlight } = await import('./flightForm');
    const errors = validateFlight({ flightNumber: 'MS777', departureAirport: 'CAI', arrivalAirport: 'DXB', departureLocalTime: '202612-01-01T10:00', arrivalLocalTime: '2026-12-01T14:00' });
    expect(errors.departureLocalTime).toMatch(/4-digit year/);
    expect(errors.arrivalLocalTime).toBeUndefined();
  });

  it('works out the flight time across zones and the local day change', async () => {
    const { summarizeFlightTime, formatFlightMinutes, describeDayOffset } = await import('./flightForm');
    // Cairo (UTC+2 in December) 10:00 -> Dubai (UTC+4) 15:20 is 3 h 20 min.
    const short = summarizeFlightTime('2026-12-20T10:00', 'Africa/Cairo', '2026-12-20T15:20', 'Asia/Dubai', 'DXB')!;
    expect(formatFlightMinutes(short.minutes)).toBe('3 h 20 min');
    expect(describeDayOffset(short.dayOffset)).toBe('lands same day');
    expect(short.warning).toBeUndefined();
    // Cairo 22:00 -> Tokyo (UTC+9) 15:30 next day is 10 h 30 min, +1 day.
    const night = summarizeFlightTime('2026-12-20T22:00', 'Africa/Cairo', '2026-12-21T15:30', 'Asia/Tokyo', 'HND')!;
    expect(formatFlightMinutes(night.minutes)).toBe('10 h 30 min');
    expect(describeDayOffset(night.dayOffset)).toBe('lands +1 day');
  });

  it('warns when the arrival is not after the departure or over 20 hours, and waits for both zones', async () => {
    const { summarizeFlightTime } = await import('./flightForm');
    expect(summarizeFlightTime('2026-12-20T10:00', 'Africa/Cairo', '2026-12-20T10:00', 'Asia/Dubai', 'DXB')!.warning).toMatch(/not after/);
    expect(summarizeFlightTime('2026-12-20T10:00', 'Africa/Cairo', '2026-12-21T12:00', 'Asia/Dubai', 'DXB')!.warning).toMatch(/over 20 hours/);
    expect(summarizeFlightTime('2026-12-20T10:00', undefined, '2026-12-20T12:00', 'Asia/Dubai')).toBeNull();
  });

  it('labels a zone with its UTC offset', async () => {
    const { zoneLabel } = await import('./flightForm');
    expect(zoneLabel('Asia/Dubai')).toBe('Asia/Dubai (UTC+4)');
    expect(zoneLabel('Asia/Kolkata')).toBe('Asia/Kolkata (UTC+5:30)');
  });
});
