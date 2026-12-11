'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { usePollBooking, type BookingType } from '@/api/usePollBooking';
import { Alert } from './Alert';
import { Countdown } from './Countdown';
import { Skeleton } from './Skeleton';
import { Spinner } from './Spinner';
import { StatusBadge } from './StatusBadge';

export interface BookingStatusProps {
  type: BookingType;
  bookingId: string;
}

/**
 * FLT-23 / HTL-17: the state of one booking after payment. It asks the backend until the Stripe webhook has
 * confirmed the booking (see `usePollBooking`) and shows one of: waiting, confirmed, expired, cancelled, a
 * "taking longer than usual" message with a refresh button, or a load error with a retry.
 */
export function BookingStatus({ type, bookingId }: BookingStatusProps) {
  const p = usePhrase();
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('bookingStatus');
  const { phase, booking, error, refresh } = usePollBooking(type, bookingId);
  const noun = type === 'flight' ? 'booking' : 'reservation';

  if (phase === 'loading') {
    return (
      <div aria-busy="true">
        <Spinner label={t('loadingYourNoun', { noun: p(noun) })} />
        <Skeleton lines={3} />
      </div>
    );
  }

  if (phase === 'unavailable') {
    return (
      <Alert variant="warning" title={t('thisNounIsNoLongerOpen', { noun: p(noun) })} hint={t('itHasExpiredOrBeenCancelled')}>
        <p>{t('weCannotShowItsDetailsAny')}</p>
      </Alert>
    );
  }

  if (phase === 'error' || !booking) {
    const friendly = toFriendlyError(error);
    return (
      <Alert variant="error" hint={friendly.hint} onRetry={refresh}>
        {friendly.message}
      </Alert>
    );
  }

  const badge = <StatusBadge status={booking.status} />;

  if (phase === 'confirmed') {
    return (
      <Alert variant="success" title={t('yourNounIsConfirmed', { noun: p(noun) })}>
        <p>
          {badge} {t('bookingReference')} <strong>{booking.bookingReference ?? '—'}</strong>
        </p>
      </Alert>
    );
  }

  if (phase === 'expired') {
    return (
      <Alert variant="warning" title={t('timeToPayRanOut')} hint={t('nothingWasChargedStartANew', { noun: p(noun) })}>
        <p>{badge} {t('theHoldOnThisNounHas', { noun: p(noun) })}</p>
      </Alert>
    );
  }

  if (phase === 'cancelled') {
    return (
      <Alert variant="warning" title={t('thisNounWasCancelled', { noun: p(noun) })}>
        <p>{badge}</p>
      </Alert>
    );
  }

  if (phase === 'timeout') {
    return (
      <Alert
        variant="warning"
        title={t('stillWaitingForConfirmation')}
        hint={t('yourPaymentMayNeedALittle')}
        onRetry={refresh}
        retryLabel={t('refreshStatus')}
      >
        <p>{badge} {t('weHaveNotHeardBackFrom')}</p>
      </Alert>
    );
  }

  return (
    <Alert variant="info" title={t('confirmingYourPayment')}>
      <p>
        {badge} {t('thisUsuallyTakesAFewSeconds')}
      </p>
      {booking.holdExpiresAt ? (
        <p>
          <Countdown expiresAt={booking.holdExpiresAt} onExpire={refresh} />
        </p>
      ) : null}
    </Alert>
  );
}
