import { describe, expect, it } from 'vitest';
import { addDaysUtc, freeRangeLabel, freeRangesText, guestLimitText, hotelStars, isRealCalendarDate, roomTitle, stayDateError } from './hotelDetails';

describe('freeRangesText (search card, Q4)', () => {
  const r = (startDate: string, endDate: string) => ({ startDate, endDate });

  it('lists each room range as it is, so overlapping ranges are not joined', () => {
    expect(freeRangesText([r('2027-01-08', '2027-01-10'), r('2027-01-09', '2027-01-12')])).toBe('8 Jan – 10 Jan, 9 Jan – 12 Jan');
  });

  it('shows at most two ranges, then "and more"', () => {
    expect(freeRangesText([r('2027-01-08', '2027-01-10')])).toBe('8 Jan – 10 Jan');
    expect(freeRangesText([r('2027-01-08', '2027-01-10'), r('2027-01-09', '2027-01-12'), r('2027-01-10', '2027-01-12')]))
      .toBe('8 Jan – 10 Jan, 9 Jan – 12 Jan, and more');
  });
});

describe('guestLimitText', () => {
  it('uses the singular for one guest', () => {
    expect(guestLimitText(1)).toBe('Up to 1 guest');
    expect(guestLimitText(2)).toBe('Up to 2 guests');
  });
});

describe('roomTitle', () => {
  it('puts the type before a name that does not say it', () => {
    expect(roomTitle({ type: 'Single', name: 'B1' })).toBe('Single room B1');
  });

  it('does not repeat the type when the name already says it', () => {
    expect(roomTitle({ type: 'Single', name: 'B1 Single Room' })).toBe('B1 Single Room');
    expect(roomTitle({ type: 'King', name: 'Superior King' })).toBe('Superior King');
    expect(roomTitle({ type: 'Suite', name: 'Presidential suite' })).toBe('Presidential suite');
  });

  it('does not mistake a longer word for the type', () => {
    expect(roomTitle({ type: 'Twin', name: 'Twinkle' })).toBe('Twin room Twinkle');
  });
});

describe('freeRangeLabel (Q4)', () => {
  it('names the free part from its first night to its check-out day, in UTC', () => {
    expect(freeRangeLabel({ startDate: '2026-12-08', endDate: '2026-12-10' })).toBe('Free 8 Dec – 10 Dec only');
    expect(freeRangeLabel({ startDate: '2026-12-31', endDate: '2027-01-02' })).toBe('Free 31 Dec – 2 Jan only');
  });
});

describe('hotel details date rules', () => {
  it('accepts a future stay and rejects incomplete, impossible and out-of-order dates', () => {
    expect(stayDateError('2027-03-10', '2027-03-13', '2027-03-01')).toBeUndefined();
    expect(stayDateError('2027-03-10', '', '2027-03-01')).toBe('Choose both check-in and check-out dates.');
    expect(stayDateError('2027-02-30', '2027-03-13', '2027-03-01')).toBe('Choose real check-in and check-out dates.');
    expect(stayDateError('2027-03-10', '2027-03-10', '2027-03-01')).toBe('Check-out must be after check-in.');
    expect(stayDateError('2027-02-28', '2027-03-02', '2027-03-01')).toBe('Check-in cannot be in the past.');
  });

  it('handles calendar boundaries and clamps hotel stars to the display range', () => {
    expect(isRealCalendarDate('2028-02-29')).toBe(true);
    expect(isRealCalendarDate('2027-02-29')).toBe(false);
    expect(addDaysUtc('2027-03-31', 1)).toBe('2027-04-01');
    expect(hotelStars(4)).toBe('★★★★☆');
    expect(hotelStars(8)).toBe('★★★★★');
  });
});
