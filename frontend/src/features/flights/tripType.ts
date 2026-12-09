/** FLT-12 / ITN-26: a search is one way or a round trip. Shared by the main search and the itinerary Flights tab. */
export type TripType = 'ONE_WAY' | 'ROUND_TRIP';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(text: string): boolean {
  if (!DATE.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * The return-date rule both forms use: required and on or after the departure for a round trip, ignored for one
 * way. Returns the message to show on the field, or undefined when it is fine.
 */
export function returnDateError(tripType: TripType, departureDate: string, returnDate: string): string | undefined {
  if (tripType === 'ONE_WAY') return undefined;
  if (!returnDate.trim()) return 'Choose a return date, or pick One way.';
  if (!isRealDate(returnDate)) return 'Choose a real calendar date.';
  if (isRealDate(departureDate) && returnDate < departureDate) return 'The return date must be on or after the departure date.';
  return undefined;
}
