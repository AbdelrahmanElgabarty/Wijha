'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';

/**
 * FLT-17: an unknown or removed flight (or one whose airline is no longer active) is a friendly
 * flight-specific not-found, not the generic page. Only this segment uses it.
 */
export function FlightNotFound() {
  const t = useTranslations('flightsNotFoundDetail');
  return (
    <>
      <PageHeader
        title={t('flightNotFound')}
        description={t('thisFlightMayHaveBeenRemoved')}
      />
      <EmptyState
        icon="✈️"
        title={t('noFlightHere')}
        description={t('checkTheAddressOrSearchFor')}
        action={{ label: t('searchFlights'), href: '/flights' }}
      />
    </>
  );
}
