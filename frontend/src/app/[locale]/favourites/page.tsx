import type { Metadata } from 'next';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { FavouritesList } from '@/features/favourites/FavouritesList';
import { SITE_NAME } from '@/lib/brand';

export const metadata: Metadata = { title: `Favourites | ${SITE_NAME}` };

/** BON-02: /favourites, for any signed-in user (the backend sets no role on these routes). */
export default function FavouritesPage() {
  return (
    <RequireAuth>
      <PageHeader title="Favourites" description="Hotels and public itineraries you saved. The newest is first." />
      <FavouritesList />
    </RequireAuth>
  );
}
