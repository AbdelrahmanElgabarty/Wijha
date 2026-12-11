import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FlightTimeSummaryLine } from './FlightTimeSummaryLine';

const line = (departureLocal: string, arrivalLocal: string, arrivalZone = 'Asia/Dubai', arrivalAirport = 'DXB') =>
  render(<FlightTimeSummaryLine departureLocal={departureLocal} departureZone="Africa/Cairo" arrivalLocal={arrivalLocal}
    arrivalZone={arrivalZone} arrivalAirport={arrivalAirport} />);

describe('FlightTimeSummaryLine (final test B2 / D3, text from en.json)', () => {
  it('shows the flight time and the local day it lands', () => {
    line('2026-12-20T10:00', '2026-12-20T15:20');
    expect(screen.getByTestId('flight-time-summary')).toHaveTextContent('Flight time: 3 h 20 min · lands same day');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('says +1 day for an overnight flight, and minutes only under an hour', () => {
    const { unmount } = line('2026-12-20T22:00', '2026-12-21T15:30', 'Asia/Tokyo', 'HND');
    expect(screen.getByTestId('flight-time-summary')).toHaveTextContent('Flight time: 10 h 30 min · lands +1 day');
    unmount();
    line('2026-12-20T10:00', '2026-12-20T12:45');
    expect(screen.getByTestId('flight-time-summary')).toHaveTextContent('Flight time: 45 min');
  });

  it('warns about an arrival that is not after the departure, or a flight over 20 hours', () => {
    const { unmount } = line('2026-12-20T10:00', '2026-12-20T10:00');
    expect(screen.getByRole('status')).toHaveTextContent("The arrival is not after the departure. Enter the arrival in DXB's local time.");
    unmount();
    line('2026-12-20T10:00', '2026-12-21T12:00', 'Asia/Dubai', '');
    expect(screen.getByRole('status')).toHaveTextContent("That is over 20 hours. Check that the arrival is in the arrival airport's local time.");
  });
});
