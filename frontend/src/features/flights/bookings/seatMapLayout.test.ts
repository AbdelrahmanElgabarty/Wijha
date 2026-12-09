import { describe, expect, it } from 'vitest';
import { cabinRows, seatPosition } from './seatMapLayout';

const seat = (label: string) => ({ seat: label });

describe('seat map layout (FLT-28, row 11)', () => {
  it('names window, middle and aisle seats from the letter', () => {
    expect(['1A', '1B', '1C', '1D', '1E', '1F'].map(seatPosition)).toEqual([
      'window', 'middle', 'aisle', 'aisle', 'middle', 'window',
    ]);
    expect(seatPosition('not a seat')).toBeNull();
  });

  it('puts A B C left of the aisle and D E F right of it, rows in number order', () => {
    const rows = cabinRows(['2A', '1F', '1A', '10C', '1C', '2F', '1B', '1D', '1E'].map(seat));

    expect(rows.map((row) => row.row)).toEqual([1, 2, 10]);
    expect(rows[0].left.map((entry) => entry?.seat)).toEqual(['1A', '1B', '1C']);
    expect(rows[0].right.map((entry) => entry?.seat)).toEqual(['1D', '1E', '1F']);
  });

  it('keeps the gaps of a partly filled row in place', () => {
    const [row] = cabinRows(['3A', '3B'].map(seat));

    expect(row.left.map((entry) => entry?.seat ?? null)).toEqual(['3A', '3B', null]);
    expect(row.right).toEqual([null, null, null]);
  });

  it('leaves out anything that is not a seat label', () => {
    expect(cabinRows([seat('1A'), seat('XX')]).map((row) => row.row)).toEqual([1]);
  });
});
