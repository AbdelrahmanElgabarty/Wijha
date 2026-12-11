'use client';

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
import { toFriendlyError } from '@/lib/apiError';
import { formatInZone } from '@/lib/formatInZone';
import { flightKey, type FlightDetails } from '../api';
import { CabinsPanel } from './CabinsPanel';
import { CancelFlightPanel } from './CancelFlightPanel';
import { FlightTimesForm } from './FlightTimesForm';

/** FLT-04 / FLT-05 / FLT-06: one flight of the airline moderator: change it, manage its cabins, cancel it. */
export function FlightManage({ flightId }: { flightId: string }) {
  const t = useTranslations('airlineFlights');
  const flight = useApi<FlightDetails>(flightKey(flightId));
  const { user } = useAuth();
  // The refund summary lives in the cancel panel, so keep it mounted after the refetch turns the flight CANCELLED.
  const [justCancelled, setJustCancelled] = useState(false);
  const crumbs = [{ label: 'Home', href: '/airline' }, { label: 'Flights', href: '/airline/flights' }];

  if (flight.isLoading) return <Skeleton lines={6} />;
  if (flight.error || !flight.data) {
    const { message, hint, retryable } = toFriendlyError(flight.error);
    return (
      <>
        <Breadcrumbs items={[...crumbs, { label: 'Flight' }]} />
        <PageHeader title="Flight" />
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
        <Breadcrumbs items={[...crumbs, { label: 'Flight' }]} />
        <PageHeader title="Flight not found" description="This flight does not belong to your airline, or the link is wrong." />
        <EmptyState title="No flight of yours here" description="Open one of your own flights from the list." action={{ label: 'Your flights', href: '/airline/flights' }} />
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
      <PageHeader title={`Flight ${data.flightNumber}`} description={`${data.departureAirport.iataCode} to ${data.arrivalAirport.iataCode}, departs ${formatInZone(data.departureAt, data.departureAirport.timeZone, { showZone: true })}`} />
      <p>
        Status: <StatusBadge status={data.status} />
      </p>
      {/* Final test C2: a round trip is this flight plus a separate return flight; travellers pair them in search. */}
      <p className="field-hint">
        {t('roundTripHint')}{' '}
        <Link href={`/airline/flights/new?from=${data.arrivalAirport.iataCode}&to=${data.departureAirport.iataCode}`}>{t('createReturn')}</Link>
      </p>
      {scheduled ? null : <Alert variant="info">This flight is {data.status === 'CANCELLED' ? 'cancelled' : 'no longer scheduled'}, so it can only be viewed.</Alert>}
      <Card title="Cabins">
        <CabinsPanel flightId={data.id} currency={data.currency} editable={scheduled} />
      </Card>
      {scheduled ? (
        <Card title="Route and times">
          <FlightTimesForm key={`${data.departureLocal}${data.arrivalLocal}${data.departureAirport.iataCode}${data.arrivalAirport.iataCode}`} flight={data} onSaved={refresh} />
        </Card>
      ) : null}
      {scheduled || justCancelled ? (
        <Card title="Cancel flight">
          <CancelFlightPanel flightId={data.id} flightNumber={data.flightNumber} currency={data.currency} onCancelled={afterCancel} />
        </Card>
      ) : null}
    </>
  );
}
