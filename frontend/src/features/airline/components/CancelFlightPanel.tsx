'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert } from '@/components/Alert';
import { useConfirm } from '@/components/ConfirmProvider';
import { formatMoney } from '@/lib/formatMoney';
import { cancelFlight, type FlightCancellation } from '../api';

/** FLT-06: cancel a flight. Every booking is cancelled and refunded in full, so it asks first and then shows the outcome. */
export function CancelFlightPanel({ flightId, flightNumber, currency, onCancelled }: { flightId: string; flightNumber: string; currency: string; onCancelled: () => void }) {
  const toFriendlyError = useFriendlyError();
  const t = useTranslations('cancelFlightPanel');
  const confirm = useConfirm();
  const [result, setResult] = useState<FlightCancellation | null>(null);
  const [error, setError] = useState<ReturnType<typeof toFriendlyError> | null>(null);

  async function run() {
    setError(null);
    try {
      const ok = await confirm({
        title: t('cancelFlightFlightnumber', { flightNumber }),
        message: t('everyConfirmedBookingWillBeCancelled'),
        confirmLabel: t('cancelFlight'),
        cancelLabel: t('keepFlight'),
        destructive: true,
        onConfirm: async () => {
          setResult(await cancelFlight(flightId));
        },
      });
      if (ok) onCancelled();
    } catch (failure) {
      setError(toFriendlyError(failure));
    }
  }

  return (
    <div>
      {error ? (
        <Alert variant="error" hint={error.hint} onRetry={error.retryable ? () => void run() : undefined}>
          {error.message}
        </Alert>
      ) : null}
      {result ? (
        <Alert variant={result.complete ? 'success' : 'warning'} title={t('flightCancelled')}>
          {t('bookingscancelledBookingsCancelledHoldsreleasedHoldsReleased', { bookingsCancelled: result.bookingsCancelled, holdsReleased: result.holdsReleased, amount: formatMoney(result.refundedCents, currency), refundsIssued: result.refundsIssued, value: result.complete ? '' : ` ${t('someRefundsAreStillBeingProcessed')}` })}
        </Alert>
      ) : (
        <button type="button" className="btn btn-danger" onClick={() => void run()}>
          {t('cancelThisFlight')}
        </button>
      )}
    </div>
  );
}
