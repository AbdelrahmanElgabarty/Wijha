import {
  bookingTotalCents,
  childFareCents,
  childFareRuleOf,
  childFareUnder,
  infantFareCents,
  seatsNeeded,
} from './booking-price';

describe('booking price (FLT-22)', () => {
  it('infants take no seat: seats = adults + children', () => {
    expect(seatsNeeded({ adults: 2, children: 1, infants: 2 })).toBe(3);
    expect(seatsNeeded({ adults: 1, children: 0, infants: 1 })).toBe(1);
  });

  it('an infant pays 10% of the fare, rounded to the nearest cent', () => {
    expect(infantFareCents(45000)).toBe(4500);
    expect(infantFareCents(45005)).toBe(4501); // 4500.5 rounds up
    expect(infantFareCents(44994)).toBe(4499); // 4499.4 rounds down
    expect(infantFareCents(0)).toBe(0);
  });

  it('a child pays half the fare, rounded to the nearest cent (Q1, FLT-12(b) spec change)', () => {
    expect(childFareCents(45000)).toBe(22500);
    expect(childFareCents(45001)).toBe(22501); // 22500.5 rounds up
    expect(childFareCents(0)).toBe(0);
  });

  it('a booking with a stored child fare is priced HALF; one without (made before Q1) FULL', () => {
    expect(childFareRuleOf({ childFareCents: 22500 })).toBe('HALF');
    expect(childFareRuleOf({ childFareCents: 0 })).toBe('HALF');
    expect(childFareRuleOf({})).toBe('FULL');
    expect(childFareRuleOf({ childFareCents: null })).toBe('FULL');
    expect(childFareUnder('HALF', 45000)).toBe(22500);
    expect(childFareUnder('FULL', 45000)).toBe(45000);
  });

  it('total = adults x fare + children x half fare + infants x infant fare, in integer cents', () => {
    expect(
      bookingTotalCents(45000, { adults: 2, children: 1, infants: 1 }),
    ).toBe(2 * 45000 + 22500 + 4500);
    expect(
      bookingTotalCents(45000, { adults: 1, children: 0, infants: 0 }),
    ).toBe(45000);
  });

  it('adds the extra-baggage fee (FLT-19) on top of the fares, and defaults to no fee', () => {
    const counts = { adults: 1, children: 0, infants: 0 };
    expect(bookingTotalCents(45000, counts, 3000)).toBe(48000);
    expect(bookingTotalCents(45000, counts, 0)).toBe(45000);
    expect(bookingTotalCents(45000, counts)).toBe(45000);
    expect(
      bookingTotalCents(45000, { adults: 2, children: 1, infants: 1 }, 6000),
    ).toBe(2 * 45000 + 22500 + 4500 + 6000);
  });

  it('the FULL rule (bookings made before Q1) prices a child at the full fare', () => {
    expect(
      bookingTotalCents(45000, { adults: 2, children: 1, infants: 1 }, 6000, 'FULL'),
    ).toBe(3 * 45000 + 4500 + 6000);
  });

  it('always returns a whole number of cents', () => {
    const total = bookingTotalCents(12345, {
      adults: 3,
      children: 2,
      infants: 3,
    });
    expect(Number.isInteger(total)).toBe(true);
  });
});
