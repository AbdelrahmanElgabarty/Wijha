import { usePageLocale } from '@/i18n/pageLocale';
import { pageMetadata } from '@/i18n/metadata';
import { useTranslations } from 'next-intl';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/PageHeader';
import { RequireAuth } from '@/components/RequireAuth';
import { FavouritesList } from '@/features/favourites/FavouritesList';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ locale?: string }> }): Promise<Metadata> {
  return await pageMetadata(params, 'favourites');
}

/** BON-02: /favourites, for any signed-in user (the backend sets no role on these routes). */
export default function FavouritesPage({ params }: { params?: Promise<{ locale?: string }> }) {
  usePageLocale(params);
  const t = useTranslations('favouritesPage');
  return (
    <RequireAuth>
      <PageHeader title={t('favourites')} description={t('hotelsAndPublicItinerariesYouSaved')} />
      <FavouritesList />
    </RequireAuth>
  );
}
