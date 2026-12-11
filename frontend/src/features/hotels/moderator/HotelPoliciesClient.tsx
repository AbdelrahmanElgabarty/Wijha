'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { hotelProfileKey, type HotelPolicies, type HotelProfile } from '@/api/hotels';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { useAuth } from '@/components/AuthProvider';
import { HotelCancellationTiersForm } from './HotelCancellationTiersForm';
import { HotelCheckTimesForm } from './HotelCheckTimesForm';
import styles from './hotelModerator.module.css';

/**
 * HTL-09 / HTL-10: the hotel moderator's policies page. The stored policies come with the hotel profile (the same
 * key the profile page uses), so a save updates that cache and both forms show what the server now holds.
 */
export function HotelPoliciesClient({
  initialHotelId,
  initialProfile,
}: {
  initialHotelId: string | null;
  initialProfile?: HotelProfile;
}) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('hotelPoliciesClient');
  const { user, loading } = useAuth();
  const hotelId =
    user?.role === 'HOTEL_MODERATOR' ? user.hotelId : loading ? initialHotelId ?? undefined : undefined;
  const hasInitial = Boolean(hotelId && hotelId === initialHotelId && initialProfile);
  const { data: hotel, error, isLoading, mutate } = useApi<HotelProfile>(
    hotelId ? hotelProfileKey(hotelId) : null,
    hasInitial ? { fallbackData: initialProfile } : undefined,
  );

  const friendly = error ? toFriendlyError(error) : null;

  // A save returns the stored policies; put them into the profile cache so both forms show what the server holds.
  const applySaved = (updated: HotelPolicies) =>
    mutate((current) => (current ? { ...current, policies: updated } : current), { revalidate: false });

  return (
    <>
      <Breadcrumbs items={[{ label: t('hotel'), href: '/hotel' }, { label: t('policies') }]} />
      <PageHeader title={t('hotelPolicies')} description={t('setTheStandardCheckInAnd')} />
      {!hotelId ? (
        <Alert variant="error">{t('yourModeratorAccountIsNotLinked')}</Alert>
      ) : isLoading && !hotel ? (
        <div role="status" aria-busy="true">
          {t('loadingYourHotelPolicies')}
          <Skeleton lines={3} />
        </div>
      ) : friendly ? (
        <Alert variant="error" hint={friendly.hint} onRetry={friendly.retryable ? () => void mutate() : undefined}>
          {friendly.message}
        </Alert>
      ) : hotel ? (
        <div className={styles.profileContent}>
          <Card>
            <h2>{t('checkInAndCheckOut')}</h2>
            <HotelCheckTimesForm
              key={`${hotel.id}-${hotel.policies.checkInTime}-${hotel.policies.checkOutTime}`}
              hotelId={hotel.id}
              policies={hotel.policies}
              onSaved={applySaved}
            />
          </Card>
          <Card>
            <h2>{t('cancellationTiers')}</h2>
            <HotelCancellationTiersForm
              key={`${hotel.id}-${JSON.stringify(hotel.policies.cancellationTiers)}`}
              hotelId={hotel.id}
              tiers={hotel.policies.cancellationTiers}
              onSaved={applySaved}
            />
          </Card>
        </div>
      ) : (
        <Alert variant="error" hint={t('tryAgainOrAskAnAdmin')}>
          {t('yourHotelPoliciesCouldNotBe')}
        </Alert>
      )}
    </>
  );
}
