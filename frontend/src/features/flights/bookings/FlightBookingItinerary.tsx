import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import type { FlightBookingListItem } from '@/api/flightBookings';
import { formatInZone } from '@/lib/formatInZone';
import { formatMoney } from '@/lib/formatMoney';
import { CABIN_LABELS } from '../searchParams';
import styles from './flight-bookings.module.css';

type BookingSegment = FlightBookingListItem['segments'][number];

export function FlightBookingItinerary({ segments, currency }: { segments: BookingSegment[]; currency: string }) {
  const p = usePhrase();
  const t = useTranslations('flightBookingItinerary');
  if (segments.length === 0) return <p className="field-hint">{t('flightDetailsAreUnavailable')}</p>;

  return (
    <ol className={styles.segmentList}>
      {segments.map((segment, index) => (
        <li className={styles.segment} key={`${segment.flightId}:${index}`}>
          <div className={styles.segmentHeading}>
            <h3>{index === 0 ? t('outbound') : segments.length === 2 && index === 1 ? t('return') : t('flightIndex', { index: index + 1 })}</h3>
            <span>{segment.flight.flightNumber}</span>
          </div>
          <dl className="flight-times">
            <div>
              <dt>{t('from')}</dt>
              <dd>
                <strong>{segment.flight.departureAirport}</strong>
                <time dateTime={segment.flight.departureAt}>
                  {formatInZone(segment.flight.departureAt, segment.flight.departureTimeZone, { showZone: true })}
                </time>
              </dd>
            </div>
            <div>
              <dt>{t('to')}</dt>
              <dd>
                <strong>{segment.flight.arrivalAirport}</strong>
                <time dateTime={segment.flight.arrivalAt}>
                  {formatInZone(segment.flight.arrivalAt, segment.flight.arrivalTimeZone, { showZone: true })}
                </time>
              </dd>
            </div>
            <div>
              <dt>{t('cabin')}</dt>
              <dd>{p(CABIN_LABELS[segment.cabinClass])}</dd>
            </div>
            <div>
              <dt>{t('seats')}</dt>
              <dd>{segment.seats}</dd>
            </div>
          </dl>
          <p className={styles.segmentFare}>
            {t('adultFareAmountChildFareAmount2', { amount: formatMoney(segment.farePerPassengerCents, currency), amount2: formatMoney(segment.childFareCents, currency), amount3: formatMoney(segment.infantFareCents, currency), amount4: formatMoney(segment.baggageFeeCents, currency) })}
          </p>
        </li>
      ))}
    </ol>
  );
}
