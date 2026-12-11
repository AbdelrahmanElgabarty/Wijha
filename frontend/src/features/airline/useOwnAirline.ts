'use client';

import { useAuth } from '@/components/AuthProvider';
import { useApi } from '@/api/useApi';
import { airlineKey, type Airline } from './api';

/**
 * B2 / ACC-15: the signed-in airline moderator's own airline (the same request the airline home makes, so SWR
 * shares it). `deactivated` is true only once the airline has loaded and an admin has deactivated it; while it
 * loads, or if it cannot be loaded, nothing is disabled and the backend still decides.
 */
export function useOwnAirline(): { airline: Airline | undefined; deactivated: boolean } {
  const { user } = useAuth();
  const airlineId = user?.role === 'AIRLINE_MODERATOR' ? (user.airlineId ?? null) : null;
  const { data } = useApi<Airline>(airlineId ? airlineKey(airlineId) : null);
  return { airline: data, deactivated: data?.isActive === false };
}
