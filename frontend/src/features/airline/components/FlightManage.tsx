'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { Card } from '@/components/Card';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { useApi } from '@/api/useApi';
import { useAuth } from '@/components/AuthProvider';
import { EmptyState } from '@/components/EmptyState';
import { formatInZone } from '@/lib/formatInZone';
import { flightKey, type FlightDetails } from '../api';
import { CabinsPanel } from './CabinsPanel';
import { CancelFlightPanel } from './CancelFlightPanel';
import { FlightTimesForm } from './FlightTimesForm';

/** FLT-04 / FLT-05 / FLT-06: one flight of the airline moderator: change it, manage its cabins, cancel it. */
export function FlightManage({ flightId }: { flightId: string }) {
  const toFriendlyError = useFriendlyError();
  const tx = useTranslations('flightManage');
  const t = useTranslations('airlineFlights');
  const flight = useApi<FlightDetails>(flightKey(flightId));
  const { user } = useAuth();
  // The refund summary lives in the cancel panel, so keep it mounted after the refetch turns the flight CANCELLED.
  const [justCancelled, setJustCancelled] = useState(false);
  const crumbs = [{ label: tx('home'), href: '/airline' }, { label: tx('flights'), href: '/airline/flights' }];

  if (flight.isLoading) return <Skeleton lines={6} />;
  if (flight.error || !flight.data) {
    const { message, hint, retryable } = toFriendlyError(flight.error);
    return (
      <>
        <Breadcrumbs items={[...crumbs, { label: tx('flight') }]} />
        <PageHeader title={tx('flight')} />
        <Alert variant="error" hint={hint} onRetry={retryable ? () => void flight.mutate() : undefined}>
          {message}
        </Alert>
      </>
    );
  }

  const data = flight.data;
  // The public flight endpoint returns any airline's flight. Another airline's flight is shown as not found here,
  // instead of its header followed by permission errors from the moderator-only parts of the page.
  if (user?.airlineId && data.airline.id !== user.airlineId) {
    return (
      <>
        <Breadcrumbs items={[...crumbs, { label: tx('flight') }]} />
        <PageHeader title={tx('flightNotFound')} description={tx('thisFlightDoesNotBelongTo')} />
        <EmptyState title={tx('noFlightOfYoursHere')} description={tx('openOneOfYourOwnFlights')} action={{ label: tx('yourFlights'), href: '/airline/flights' }} />
      </>
    );
  }
  const scheduled = data.status === 'SCHEDULED';
  const refresh = () => void flight.mutate();
  const afterCancel = () => {
    setJustCancelled(true);
    refresh();
  };
  return (
    <>
      <Breadcrumbs items={[...crumbs, { label: data.flightNumber }]} />
      <PageHeader title={tx('flightFlightnumber', { flightNumber: data.flightNumber })} description={tx('iatacodeToIatacode2DepartsDate', { iataCode: data.departureAirport.iataCode, iataCode2: data.arrivalAirport.iataCode, date: formatInZone(data.departureAt, data.departureAirport.timeZone, { showZone: true }) })} />
      <p>
        {tx('status')} <StatusBadge status={data.status} />
      </p>
      {/* Final test C2: a round trip is this flight plus a separate return flight; travellers pair them in search. */}
      <p className="field-hint">
        {t('roundTripHint')}{' '}
        <Link href={`/airline/flights/new?from=${data.arrivalAirport.iataCode}&to=${data.departureAirport.iataCode}`}>{t('createReturn')}</Link>
      </p>
      {scheduled ? null : <Alert variant="info">{tx('value', { value: data.status })}</Alert>}
      <Card title={tx('cabins')}>
        <CabinsPanel flightId={data.id} currency={data.currency} editable={scheduled} />
      </Card>
      {scheduled ? (
        <Card title={tx('routeAndTimes')}>
          <FlightTimesForm key={`${data.departureLocal}${data.arrivalLocal}${data.departureAirport.iataCode}${data.arrivalAirport.iataCode}`} flight={data} onSaved={refresh} />
        </Card>
      ) : null}
      {scheduled || justCancelled ? (
        <Card title={tx('cancelFlight')}>
          <CancelFlightPanel flightId={data.id} flightNumber={data.flightNumber} currency={data.currency} onCancelled={afterCancel} />
        </Card>
      ) : null}
    </>
  );
}
