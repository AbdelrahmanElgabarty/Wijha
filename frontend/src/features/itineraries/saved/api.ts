import type { Page, Schema } from '@/api/types';
import { api } from '@/lib/api';
import { itineraryPath } from '../api';

/** ITN-25 and ITN-26: a hotel or a flight saved to an itinerary. */
export type SavedItem = Schema<'SavedItemDto'>;
export type SavedKind = SavedItem['kind'];
export type SavedPage = Page<SavedItem>;

const segment = (kind: SavedKind) => (kind === 'HOTEL' ? 'saved-hotels' : 'saved-flights');

/** The backend keeps at most 50 of each kind, so one page of 50 is the whole list. */
export const savedListPath = (id: string, kind: SavedKind) => `${itineraryPath(id)}/${segment(kind)}?limit=50`;

export function saveHotel(id: string, hotelId: string, fromDayNumber: number): Promise<SavedItem> {
  return api<SavedItem>(`${itineraryPath(id)}/saved-hotels`, { method: 'POST', body: { hotelId, fromDayNumber } });
}

export function saveFlight(id: string, flightId: string): Promise<SavedItem> {
  return api<SavedItem>(`${itineraryPath(id)}/saved-flights`, { method: 'POST', body: { flightId } });
}

export function removeSaved(id: string, kind: SavedKind, savedId: string): Promise<void> {
  return api<void>(`${itineraryPath(id)}/${segment(kind)}/${encodeURIComponent(savedId)}`, { method: 'DELETE' });
}
