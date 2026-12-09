/** Pure rules of the hotel search (HTL-11). No database: everything here is unit tested on its own. */

export interface DateRange {
  startDate: string;
  endDate: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const toUtcDay = (date: string): number => Date.parse(`${date}T00:00:00.000Z`);

/** Number of nights of a stay [checkIn, checkOut): checkout day is not a night. Both are YYYY-MM-DD, checkOut > checkIn. */
export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((toUtcDay(checkOut) - toUtcDay(checkIn)) / DAY_MS);
}

/** Today's date in UTC as YYYY-MM-DD (contracts section 3: dates are UTC). */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * True if every night checkIn ... checkOut-1 is bookable. Ranges are half-open [startDate, endDate), so a range
 * ending on a day and the next one starting on it are adjacent and together cover the nights between: the ranges
 * are walked in order and "merged" on the fly (HTL-04 allows adjacent ranges, a gap or an uncovered night fails).
 */
export function coversStay(ranges: DateRange[], checkIn: string, checkOut: string): boolean {
  let coveredUntil = checkIn; // every night before this day is already covered
  for (const range of [...ranges].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    if (range.startDate > coveredUntil) return false; // a gap: the night `coveredUntil` is not available
    if (range.endDate > coveredUntil) coveredUntil = range.endDate;
    if (coveredUntil >= checkOut) return true;
  }
  return coveredUntil >= checkOut;
}

/** The day after a YYYY-MM-DD date. */
function nextDay(date: string): string {
  return new Date(toUtcDay(date) + DAY_MS).toISOString().slice(0, 10);
}

const nightIn = (night: string, range: DateRange) => range.startDate <= night && night < range.endDate;

/**
 * Q4 (live-test plan, option A): the nights of the stay [checkIn, checkOut) on which a room is free, as half-open
 * ranges [startDate, endDate) inside the stay (endDate is the check-out day of that free part). A night is free when
 * an availability range covers it and no blocked or reserved range does. Same half-open rule as coversStay and
 * rangeOverlaps. Returns [] when no night is free; one range equal to the stay when every night is.
 */
export function freeRangesInStay(
  availability: DateRange[],
  unavailable: DateRange[],
  checkIn: string,
  checkOut: string,
): DateRange[] {
  const ranges: DateRange[] = [];
  let openSince: string | null = null;
  for (let night = checkIn; night < checkOut; night = nextDay(night)) {
    const free = availability.some((range) => nightIn(night, range)) && !unavailable.some((range) => nightIn(night, range));
    if (free && openSince === null) openSince = night;
    if (!free && openSince !== null) {
      ranges.push({ startDate: openSince, endDate: night });
      openSince = null;
    }
  }
  if (openSince !== null) ranges.push({ startDate: openSince, endDate: checkOut });
  return ranges;
}

/**
 * Q4 in the hotel search: the union of several half-open ranges, sorted, with overlapping or touching ranges joined
 * ([8, 10) and [10, 12) become [8, 12)). Used to say on which nights a hotel has at least one room free.
 */
export function mergeRanges(ranges: DateRange[]): DateRange[] {
  const sorted = [...ranges].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
  const merged: DateRange[] = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.startDate <= last.endDate) {
      if (range.endDate > last.endDate) last.endDate = range.endDate;
    } else {
      merged.push({ startDate: range.startDate, endDate: range.endDate });
    }
  }
  return merged;
}

export interface RoomChoice {
  maxOccupancy: number;
  pricePerNightCents: number;
}

/**
 * Feasibility check, NOT a booking: can exactly `rooms` of the given free rooms sleep `guests` people together, and
 * what is the cheapest such combination (sum of pricePerNightCents)? Small exact dynamic programme over
 * (rooms chosen, guests covered, capped at `guests`), so the answer is the true minimum and never says "no" when a
 * combination exists (e.g. one cheap big room plus one cheap small room). Returns null if no combination works.
 * Cost: O(freeRooms x rooms x guests); the DTO caps rooms and guests so this stays tiny.
 */
export function cheapestNightlyCombination(free: RoomChoice[], rooms: number, guests: number): number | null {
  if (free.length < rooms) return null;
  const INF = Number.POSITIVE_INFINITY;
  // best[k][c] = cheapest nightly price using k rooms that cover c guests (c capped at `guests`).
  const best: number[][] = Array.from({ length: rooms + 1 }, () => new Array<number>(guests + 1).fill(INF));
  best[0][0] = 0;
  for (const room of free) {
    for (let k = rooms - 1; k >= 0; k--) {
      for (let c = 0; c <= guests; c++) {
        if (best[k][c] === INF) continue;
        const covered = Math.min(guests, c + room.maxOccupancy);
        const cost = best[k][c] + room.pricePerNightCents;
        if (cost < best[k + 1][covered]) best[k + 1][covered] = cost;
      }
    }
  }
  return best[rooms][guests] === INF ? null : best[rooms][guests];
}

/** HTL-15: total price of a stay in integer cents = nights x price per night. Both are integers, so no float appears. */
export function stayTotalCents(pricePerNightCents: number, nights: number): number {
  return pricePerNightCents * nights;
}

/**
 * HTL-06: Mongo condition (for `$elemMatch`) that is true for a [startDate, endDate) sub-document overlapping the
 * half-open range [startDate, endDate): existing.start < end AND existing.end > start. Adjacent ranges do NOT
 * overlap. One definition of "overlap" for a room's blocked ranges, shared by the block rule, search and the hold.
 */
export function rangeOverlaps(startDate: string, endDate: string): { startDate: { $lt: string }; endDate: { $gt: string } } {
  return { startDate: { $lt: endDate }, endDate: { $gt: startDate } };
}
