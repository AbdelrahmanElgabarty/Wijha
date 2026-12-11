'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import useSWR from 'swr';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { useAuth } from '@/components/AuthProvider';
import { Skeleton } from '@/components/Skeleton';
import { api, type ApiError } from '@/lib/api';
import { airlinePoliciesKey, type AirlinePolicies } from '../api';
import { BaggagePolicyForm } from './BaggagePolicyForm';
import { CancellationPolicyPanel } from './CancellationPolicyPanel';

let visits = 0;
const nextVisit = () => ++visits;

/** FLT-08 / FLT-09: the airline moderator sets the baggage price and the cancellation refund tiers. */
export function PoliciesPage() {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('policiesPage');
  const { user } = useAuth();
  const airlineId = user?.airlineId;
  // The forms start from the stored values, so they are shown only once those have loaded.
  // Each visit has its own cache entry: the forms copy these values, so an older answer must never fill them.
  const [visit] = useState(nextVisit);
  const policies = useSWR<AirlinePolicies, ApiError>(
    airlineId ? [airlinePoliciesKey(airlineId), visit] : null,
    ([path]: [string, number]) => api<AirlinePolicies>(path),
    { revalidateOnFocus: false },
  );
  const failure = policies.error ? toFriendlyError(policies.error) : null;
  return (
    <>
      <Breadcrumbs items={[{ label: t('home'), href: '/airline' }, { label: t('policies') }]} />
      <PageHeader title={t('airlinePolicies')} description={t('whatPassengersPayForExtraBags')} />
      {airlineId && !policies.data ? (
        failure ? (
          <Alert variant="error" hint={failure.hint} onRetry={() => void policies.mutate()}>
            {failure.message}
          </Alert>
        ) : (
          <div aria-busy="true" aria-label={t('loadingPolicies')}>
            <Skeleton />
          </div>
        )
      ) : airlineId && policies.data ? (
        <>
          <Card title={t('extraBaggage')}>
            <BaggagePolicyForm airlineId={airlineId} current={policies.data.baggagePolicy ?? undefined} />
          </Card>
          <Card title={t('cancellationRefunds')}>
            <CancellationPolicyPanel airlineId={airlineId} current={policies.data.cancellationTiers} />
          </Card>
        </>
      ) : (
        <Alert variant="warning">{t('yourAccountIsNotLinkedTo')}</Alert>
      )}
    </>
  );
}
