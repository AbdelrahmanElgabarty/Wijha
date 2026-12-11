'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useApi } from '@/api/useApi';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { itineraryPath, updateItinerary, type Itinerary } from '../api';
import { useItineraryActions } from '../useItineraryActions';
import { ItineraryForm } from './ItineraryForm';
import { ItineraryNotFound, isMissing } from './ItineraryNotFound';
import { VisibilityBadge } from './VisibilityBadge';

const crumbs = (id: string, title: string) => [
  { label: 'Home', href: '/' },
  { label: 'Itineraries', href: '/itineraries' },
  { label: title, href: `/itineraries/${id}` },
  { label: 'Edit' },
];

/** ITN-01 and ITN-20: edit the basics, share or unshare, and delete one itinerary. */
export function EditItinerary({ id }: { id: string }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('editItinerary');
  const router = useRouter();
  const toast = useToast();
  const { busyId, toggleVisibility, remove } = useItineraryActions();
  const { data, error, isLoading, mutate } = useApi<Itinerary>(itineraryPath(id));

  if (error && isMissing(error)) return <ItineraryNotFound />;
  if (isLoading) {
    return (
      <>
        <Spinner label={t('loadingItinerary')} />
        <Skeleton lines={4} />
      </>
    );
  }
  if (!data) {
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  return (
    <>
      <Breadcrumbs items={crumbs(data.id, data.title)} />
      <PageHeader title={t('editItinerary')} description={t('changeTheBasicsChooseWhoCan')} />
      <div className="itinerary-sections">
        <Card title={t('basics')}>
          <ItineraryForm
            // A form reads its values once. Remounting when the SAVED basics change stops it from sending stale
            // cached values back; sharing changes do not remount it, so typed edits survive them.
            key={JSON.stringify([data.title, data.countryCodes, data.startDate])}
            defaultValues={{ title: data.title, countryCodes: data.countryCodes, startDate: data.startDate }}
            submitLabel={t('saveChanges')}
            submittingLabel={t('saving')}
            cancelHref={`/itineraries/${data.id}`}
            startDateHint={t('changingItMovesTheDateOf')}
            onSave={async (values) => {
              const saved = await updateItinerary(id, values);
              await mutate(saved, { revalidate: false });
              toast.success(t('itinerarySaved'));
            }}
          />
        </Card>
        <Card title={t('sharing')}>
          <p>
            <VisibilityBadge visibility={data.visibility} isHidden={data.isHidden} />
          </p>
          <p>
            {data.isHidden
              ? t('anAdminHidThisItineraryOnly')
              : data.visibility === 'PUBLIC'
                ? t('anyoneCanFindAndReadThis')
                : t('onlyYouCanSeeThisItinerary')}
          </p>
          <button type="button" className="btn" disabled={busyId === id} onClick={() => void toggleVisibility(data, () => mutate())}>
            {data.visibility === 'PUBLIC' ? t('makePrivate') : t('makePublic')}
          </button>
        </Card>
        <Card title={t('delete')}>
          <p>{t('deletingRemovesTheItineraryWithIts')}</p>
          <button type="button" className="btn btn-danger" onClick={() => void remove(data, () => router.push('/itineraries'))}>
            {t('deleteItinerary')}
          </button>
        </Card>
      </div>
    </>
  );
}
