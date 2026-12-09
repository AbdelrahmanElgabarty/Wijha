import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FlightBookingItinerary } from './FlightBookingItinerary';
import { flightBookingListItem } from './flightBookingTestData';

describe('FlightBookingItinerary fares (Q1, FLT-12(b))', () => {
  it('shows the adult, child and infant fare of each flight', () => {
    render(<FlightBookingItinerary segments={flightBookingListItem.segments} currency="USD" />);

    expect(screen.getByText(/Adult fare \$450\.00 · child fare \$225\.00 · infant fare \$45\.00/)).toBeInTheDocument();
  });

  it('shows the full child fare a booking made before the half fare paid, as the backend reports it', () => {
    const [segment] = flightBookingListItem.segments;
    render(<FlightBookingItinerary segments={[{ ...segment, childFareCents: segment.farePerPassengerCents }]} currency="USD" />);

    expect(screen.getByText(/child fare \$450\.00/)).toBeInTheDocument();
  });
});
