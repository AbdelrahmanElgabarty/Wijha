'use client';

import { useTranslations } from 'next-intl';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

/** ITN-21: an unknown trip, a private one, or one hidden by an admin. All look the same on purpose. */
export function PublicItineraryNotFound() {
  const t = useTranslations('exploreNotFoundDetail');
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('explore'), href: '/explore' }, { label: t('itineraryNotFound') }]} />
      <PageHeader title={t('itineraryNotFound')} description={t('thisTripDoesNotExistOr')} />
      <EmptyState title={t('nothingToShowHere')} description={t('browseTheTripsThatArePublic')} action={{ label: t('exploreItineraries'), href: '/explore' }} />
    </>
  );
}
