'use client';

import { Phrase } from '@/i18n/phrases';
import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { ActionTiles } from '@/components/ActionTiles';
import { Alert } from '@/components/Alert';
import { PageHeader } from '@/components/PageHeader';
import { Skeleton } from '@/components/Skeleton';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthProvider';
import { useApi } from '@/api/useApi';
import { airlineKey, FLIGHT_STATUSES, type Airline, type AirlineHomeData } from '../api';
import { NewFlightAction } from './AirlineDeactivated';
import styles from '../airline.module.css';

const LABELS: Record<string, string> = { SCHEDULED: 'Scheduled flights', DEPARTED: 'Departed flights', CANCELLED: 'Cancelled flights' };

/** FLT-01: the airline moderator's home. The server fills it in; if the server could not (expired session) the browser loads the airline. */
export function AirlineHome({ initial }: { initial: AirlineHomeData }) {
  const toFriendlyError = useFriendlyError();
  const tiles = useTranslations('airlineHome');
  const { user } = useAuth();
  const airlineId = initial.airlineId ?? user?.airlineId ?? null;
  const { data, error, isLoading, mutate } = useApi<Airline>(airlineId ? airlineKey(airlineId) : null, { fallbackData: initial.airline });

  if (!airlineId) {
    return <Alert variant="warning">{tiles('yourAccountIsNotLinkedTo')}</Alert>;
  }
  if (isLoading && !data) return <Skeleton lines={4} />;
  if (error || !data) {
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={() => void mutate()}>
        {friendly.message}
      </Alert>
    );
  }

  return (
    <>
      <PageHeader title={data.name} description={tiles('airlineCodeCode', { code: data.code })} action={<NewFlightAction deactivated={data.isActive === false} />} />
      <p>
        <StatusBadge status={data.isActive ? 'ACTIVE' : 'INACTIVE'} />
      </p>
      {initial.counts ? (
        <ul className={styles.stats} aria-label={tiles('yourFlights')}>
          {FLIGHT_STATUSES.map((status) => (
            <li key={status} className={styles.stat}>
              <span className={styles.statValue}>{initial.counts?.[status] ?? 0}</span>
              <span className={styles.statLabel}><Phrase>{LABELS[status]}</Phrase></span>
            </li>
          ))}
        </ul>
      ) : null}
      <ActionTiles
        label={tiles('tilesLabel')}
        tiles={[
          { href: '/airline/flights', icon: 'plane', title: tiles('flightsTitle'), description: tiles('flightsText') },
          { href: '/airline/policies', icon: 'policy', title: tiles('policiesTitle'), description: tiles('policiesText') },
          { href: '/airline/profile', icon: 'profile', title: tiles('profileTitle'), description: tiles('profileText') },
        ]}
      />
    </>
  );
}
