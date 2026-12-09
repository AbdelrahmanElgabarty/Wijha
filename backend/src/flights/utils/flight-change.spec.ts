import { fareDifferenceCents, replacementTotalCents } from './flight-change';

describe('flight change pricing (FLT-27)', () => {
  const counts = { adults: 2, children: 1, infants: 1 };

  it('a booking made before the half child fare keeps full-fare children on the new flight (no surprise refund)', () => {
    // No stored child fare: 3 seats at 45,000 + 1 infant at 4,500 + 3,000 baggage, as when it was booked.
    expect(replacementTotalCents({ baggageFeeCents: 3000 }, 45000, counts)).toBe(
      142500,
    );
    // Same cabin fare on the replacement: the difference is zero, not a refund of half a child fare.
    expect(fareDifferenceCents(142500, replacementTotalCents({ baggageFeeCents: 3000 }, 45000, counts))).toBe(0);
    // A dearer replacement: the difference is only the fare change, 3 x 1,000 + 1 x 100 for the infant.
    expect(fareDifferenceCents(142500, replacementTotalCents({ baggageFeeCents: 3000 }, 46000, counts))).toBe(3100);
  });

  it('a booking made with the half child fare stays half on the new flight', () => {
    // 2 adults at 45,000 + 1 child at 22,500 + 1 infant at 4,500 + 3,000 baggage.
    const segment = { baggageFeeCents: 3000, childFareCents: 22500 };
    expect(replacementTotalCents(segment, 45000, counts)).toBe(120000);
    expect(fareDifferenceCents(120000, replacementTotalCents(segment, 45000, counts))).toBe(0);
    // A dearer replacement: 2 x 1,000 + 1 x 500 for the child + 1 x 100 for the infant.
    expect(fareDifferenceCents(120000, replacementTotalCents(segment, 46000, counts))).toBe(2600);
  });

  it('reports a zero difference when the replacement total is unchanged', () => {
    expect(fareDifferenceCents(142500, 142500)).toBe(0);
  });

  it('reports positive and negative differences in integer cents', () => {
    expect(fareDifferenceCents(142500, 150000)).toBe(7500);
    expect(fareDifferenceCents(142500, 140000)).toBe(-2500);
  });
});
