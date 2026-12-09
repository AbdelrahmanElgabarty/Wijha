export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isRealCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function addDaysUtc(value: string, days: number): string {
  if (!isRealCalendarDate(value)) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function stayDateError(checkIn: string, checkOut: string, today = todayUtc()): string | undefined {
  if (!checkIn && !checkOut) return undefined;
  if (!checkIn || !checkOut) return 'Choose both check-in and check-out dates.';
  if (!isRealCalendarDate(checkIn) || !isRealCalendarDate(checkOut)) return 'Choose real check-in and check-out dates.';
  if (checkIn < today) return 'Check-in cannot be in the past.';
  if (checkOut <= checkIn) return 'Check-out must be after check-in.';
  return undefined;
}

const stayDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Q4: "Free 8 Dec – 10 Dec only" for a free part [startDate, endDate) of a stay; endDate is its check-out day. */
export function freeRangeLabel(range: { startDate: string; endDate: string }): string {
  const day = (date: string) => stayDay.format(new Date(`${date}T00:00:00Z`));
  return `Free ${day(range.startDate)} – ${day(range.endDate)} only`;
}

/** Q4 in the search: "8 Dec – 10 Dec" for a free part [startDate, endDate) of the stay; endDate is its check-out day. */
export function stayRangeText(range: { startDate: string; endDate: string }): string {
  const day = (date: string) => stayDay.format(new Date(`${date}T00:00:00Z`));
  return `${day(range.startDate)} – ${day(range.endDate)}`;
}

export function hotelStars(rating: number): string {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  return '★'.repeat(filled) + '☆'.repeat(5 - filled);
}
