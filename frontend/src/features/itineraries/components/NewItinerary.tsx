'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { PageHeader } from '@/components/PageHeader';
import { useToast } from '@/components/ToastProvider';
import { createItinerary } from '../api';
import { EMPTY_ITINERARY } from '../itineraryForm';
import { ItineraryForm } from './ItineraryForm';

/** ITN-01: /itineraries/new. */
/** Today on this device's calendar, `YYYY-MM-DD` (a new trip cannot start before it). */
function localToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function NewItinerary() {
  const t = useTranslations('newItinerary');
  const router = useRouter();
  const toast = useToast();
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/' }, { label: t('itineraries'), href: '/itineraries' }, { label: t('newItinerary') }]} />
      <PageHeader title={t('newItinerary')} description={t('nameYourTripAndSayWhere')} />
      <ItineraryForm
        defaultValues={EMPTY_ITINERARY}
        submitLabel={t('createItinerary')}
        submittingLabel={t('creatingItinerary')}
        cancelHref="/itineraries"
        startDateHint={t('eachDayYouAddIsDated')}
        minStartDate={localToday()}
        leavesOnSave
        onSave={async (values) => {
          const created = await createItinerary(values);
          toast.success(t('itineraryCreatedOnlyYouCanSee'));
          router.push(`/itineraries/${created.id}`);
        }}
      />
    </>
  );
}
