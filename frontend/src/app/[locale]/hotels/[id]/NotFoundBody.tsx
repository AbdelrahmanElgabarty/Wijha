'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

/** An unknown or deactivated hotel gets a hotel-specific not-found, like the flight page, not the generic one. */
export function HotelNotFound() {
  const t = useTranslations('hotelsNotFoundDetail');
  return (
    <>
      <PageHeader title={t('hotelNotFound')} description={t('thisHotelMayHaveBeenRemoved')} />
      <EmptyState
        icon="🏨"
        title={t('noHotelHere')}
        description={t('checkTheAddressOrSearchFor')}
        action={{ label: t('searchHotels'), href: '/hotels' }}
      />
    </>
  );
}
