'use client';

import { useCallback, useRef } from 'react';
import { useApi } from '@/api/useApi';
import { useToast } from '@/components/ToastProvider';
import { ApiError } from '@/lib/api';
import { toFriendlyError } from '@/lib/apiError';
import { removeSaved, savedListPath, type SavedItem, type SavedKind, type SavedPage } from './api';

/**
 * The hotels or flights saved to one itinerary, and the two actions of the tabs: save and remove. Every action
 * reloads the list afterwards, and a failure is shown as a toast and leaves the list as it was.
 */
export function useSaved(id: string, kind: SavedKind) {
  const toast = useToast();
  const { data, error, mutate } = useApi<SavedPage>(savedListPath(id, kind));

  const run = useCallback(
    async (action: () => Promise<unknown>, done: string) => {
      try {
        await action();
        toast.success(done);
      } catch (failure) {
        const { message, hint } = toFriendlyError(failure);
        toast.error(`${message} ${hint}`);
        // "Already saved" and "already removed" mean the list on screen was behind: reload it either way.
        if (!(failure instanceof ApiError && (failure.statusCode === 404 || failure.statusCode === 409))) return false;
      }
      await mutate();
      return true;
    },
    [mutate, toast],
  );

  // A result card and the saved list can both remove the same item: one request per item, or the second says "not found".
  const removing = useRef(new Set<string>());
  const remove = useCallback(
    async (item: SavedItem) => {
      if (removing.current.has(item.id)) return false;
      removing.current.add(item.id);
      try {
        return await run(() => removeSaved(id, kind, item.id), 'Removed from this itinerary.');
      } finally {
        removing.current.delete(item.id);
      }
    },
    [id, kind, run],
  );

  return { items: data?.items ?? null, error, reload: mutate, run, remove };
}
