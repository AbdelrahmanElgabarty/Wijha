import {
  cancellationRefundDetail,
  flightBookingDetails,
  flightDetails,
  formatAirportTime,
  formatEmailDate,
  formatPassengerCounts,
  hotelBookingDetails,
} from './email-details';

const cairoToDubai = {
  flightNumber: 'NDA101',
  departureAirport: 'CAI',
  arrivalAirport: 'DXB',
  departureAt: new Date('2026-12-20T08:30:00Z'),
  arrivalAt: new Date('2026-12-20T11:05:00Z'),
  departureTimeZone: 'Africa/Cairo',
  arrivalTimeZone: 'Asia/Dubai',
};
const dubaiToCairo = {
  flightNumber: 'NDA102',
  departureAirport: 'DXB',
  arrivalAirport: 'CAI',
  departureAt: new Date('2026-12-29T13:45:00Z'),
  arrivalAt: new Date('2026-12-29T18:10:00Z'),
  departureTimeZone: 'Asia/Dubai',
  arrivalTimeZone: 'Africa/Cairo',
};

describe('email details (real booking data in notification emails)', () => {
  it('writes dates with the weekday and times in the airport local time', () => {
    expect(formatEmailDate('2026-12-20')).toBe('Sun, 20 Dec 2026');
    expect(formatEmailDate('not a date')).toBe('not a date');
    expect(formatAirportTime(new Date('2026-12-20T08:30:00Z'), 'Africa/Cairo', 'CAI')).toBe('Sun, 20 Dec 2026, 10:30 (CAI local time)');
  });

  it('counts passengers in words and leaves out zero counts', () => {
    expect(formatPassengerCounts({ adults: 2, children: 1, infants: 0 })).toBe('2 adults, 1 child');
    expect(formatPassengerCounts({ adults: 1, children: 0, infants: 2 })).toBe('1 adult, 2 infants');
  });

  it('lists a round trip as outbound and return with reference, passengers, cabin and total', () => {
    const rows = flightBookingDetails(
      {
        bookingReference: 'TRV-4K2M9',
        cabinClass: 'PREMIUM_ECONOMY',
        passengerCounts: { adults: 2, children: 1, infants: 0 },
        totalCents: 123450,
        currency: 'USD',
      },
      [cairoToDubai, dubaiToCairo],
    );
    expect(rows).toEqual([
      { label: 'Booking reference', value: 'TRV-4K2M9' },
      { label: 'Outbound flight', value: 'NDA101, CAI → DXB' },
      { label: 'Outbound departs', value: 'Sun, 20 Dec 2026, 10:30 (CAI local time)' },
      { label: 'Outbound arrives', value: 'Sun, 20 Dec 2026, 15:05 (DXB local time)' },
      { label: 'Outbound flight time', value: '2 h 35 min' },
      { label: 'Return flight', value: 'NDA102, DXB → CAI' },
      { label: 'Return departs', value: 'Tue, 29 Dec 2026, 17:45 (DXB local time)' },
      { label: 'Return arrives', value: 'Tue, 29 Dec 2026, 20:10 (CAI local time)' },
      { label: 'Return flight time', value: '4 h 25 min' },
      { label: 'Passengers', value: '2 adults, 1 child' },
      { label: 'Cabin', value: 'Premium economy' },
      { label: 'Total paid', value: '1234.50 USD' },
    ]);
  });

  it('lists a one-way flight without a prefix and leaves out a missing reference', () => {
    const rows = flightBookingDetails(
      { cabinClass: 'ECONOMY', passengerCounts: { adults: 1, children: 0, infants: 0 }, totalCents: 20000, currency: 'USD' },
      [cairoToDubai],
    );
    expect(rows.map((row) => row.label)).toEqual(['Flight', 'Departs', 'Arrives', 'Flight time', 'Passengers', 'Cabin', 'Total paid']);
  });

  it('lists a hotel reservation with hotel, city, dates and nights, grouped rooms, guests and total', () => {
    const rows = hotelBookingDetails(
      {
        bookingReference: 'HTL-0A1B2C3D4E5F6A7B',
        checkIn: '2026-12-20',
        checkOut: '2026-12-23',
        nights: 3,
        rooms: [
          { name: 'Deluxe double', adults: 2, children: 1 },
          { name: 'Deluxe double', adults: 2, children: 0 },
          { name: 'Single', adults: 1, children: 0 },
        ],
        totalCents: 90000,
        currency: 'EGP',
      },
      { name: 'Nile View Hotel', cityName: 'Cairo' },
    );
    expect(rows).toEqual([
      { label: 'Booking reference', value: 'HTL-0A1B2C3D4E5F6A7B' },
      { label: 'Hotel', value: 'Nile View Hotel' },
      { label: 'City', value: 'Cairo' },
      { label: 'Check-in', value: 'Sun, 20 Dec 2026' },
      { label: 'Check-out', value: 'Wed, 23 Dec 2026 (3 nights)' },
      { label: 'Rooms', value: '2 × Deluxe double, Single' },
      { label: 'Guests', value: '5 adults, 1 child' },
      { label: 'Total paid', value: '900.00 EGP' },
    ]);
  });

  it('says what a cancellation refunds, or that it refunds nothing', () => {
    expect(cancellationRefundDetail(4500, 'USD')).toEqual({
      label: 'Refund',
      value: '45.00 USD (a separate email confirms when it is sent)',
    });
    expect(cancellationRefundDetail(0, 'USD').value).toBe('No refund under the cancellation policy');
    expect(cancellationRefundDetail(undefined, 'USD').value).toBe('No refund under the cancellation policy');
  });
});

describe('final test: flight time and +1 day in emails', () => {
  it('marks a next-local-day arrival and gives the flight time', () => {
    const rows = flightDetails({
      flightNumber: 'MS985',
      departureAirport: 'CAI',
      arrivalAirport: 'HND',
      departureAt: new Date('2026-12-20T20:00:00Z'),
      arrivalAt: new Date('2026-12-21T07:00:00Z'),
      departureTimeZone: 'Africa/Cairo',
      arrivalTimeZone: 'Asia/Tokyo',
    });
    expect(rows.find((row) => row.label === 'Arrives')!.value).toMatch(/\+1 day$/);
    expect(rows.find((row) => row.label === 'Flight time')!.value).toBe('11 h 0 min');
  });
});
