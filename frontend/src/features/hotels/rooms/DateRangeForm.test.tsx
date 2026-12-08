import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addDaysUtc, todayUtc } from '../hotelDetails';
import { DateRangeForm } from './DateRangeForm';

describe('DateRangeForm (HTL-04/05/06 date pickers)', () => {
  it('offers no past day: the start picker starts today and the end picker tomorrow (UTC)', () => {
    render(
      <DateRangeForm
        submitLabel="Add dates"
        startLabel="From"
        endLabel="Check-out day"
        endHint="The last night is the day before."
        conflictMessage="These dates overlap."
        onSave={vi.fn()}
      />,
    );
    const today = todayUtc();
    expect(screen.getByLabelText(/From/)).toHaveAttribute('min', today);
    expect(screen.getByLabelText(/Check-out day/)).toHaveAttribute('min', addDaysUtc(today, 1));
  });

  it('keeps a saved range that started before today, so it can still be edited', () => {
    const start = addDaysUtc(todayUtc(), -3);
    const end = addDaysUtc(todayUtc(), 5);
    render(
      <DateRangeForm
        submitLabel="Save dates"
        startLabel="From"
        endLabel="Check-out day"
        endHint="The last night is the day before."
        conflictMessage="These dates overlap."
        defaultValues={{ startDate: start, endDate: end }}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/From/)).toHaveValue(start);
  });
});
