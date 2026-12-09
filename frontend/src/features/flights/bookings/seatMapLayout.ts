/**
 * FLT-28 / live-test row 11: lay a cabin's seats out like an aircraft. The backend numbers seats in rows of six,
 * 1A–1F (backend/src/flights/utils/seat-map.ts), so every row is A B C, the aisle, then D E F.
 */

export const LEFT_LETTERS = ['A', 'B', 'C'] as const;
export const RIGHT_LETTERS = ['D', 'E', 'F'] as const;

export type SeatPosition = 'window' | 'middle' | 'aisle';

const POSITIONS: Record<string, SeatPosition> = { A: 'window', B: 'middle', C: 'aisle', D: 'aisle', E: 'middle', F: 'window' };

const LABEL = /^(\d+)([A-F])$/;

/** Window, middle or aisle, from the seat's letter; null when the label is not a seat. */
export function seatPosition(seat: string): SeatPosition | null {
  const match = LABEL.exec(seat);
  return match ? POSITIONS[match[2]] : null;
}

export interface CabinRow<T> {
  row: number;
  /** A, B, C: null where the row has no such seat (a partly filled last row). */
  left: Array<T | null>;
  /** D, E, F. */
  right: Array<T | null>;
}

/** Rows in order, each with its seats in their place. Seats whose label isn't a seat are left out. */
export function cabinRows<T extends { seat: string }>(seats: readonly T[]): Array<CabinRow<T>> {
  const rows = new Map<number, Map<string, T>>();
  for (const seat of seats) {
    const match = LABEL.exec(seat.seat);
    if (!match) continue;
    const row = Number(match[1]);
    if (!rows.has(row)) rows.set(row, new Map());
    rows.get(row)!.set(match[2], seat);
  }
  return [...rows.keys()]
    .sort((a, b) => a - b)
    .map((row) => {
      const inRow = rows.get(row)!;
      return {
        row,
        left: LEFT_LETTERS.map((letter) => inRow.get(letter) ?? null),
        right: RIGHT_LETTERS.map((letter) => inRow.get(letter) ?? null),
      };
    });
}
