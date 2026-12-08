'use client';

import { useState } from 'react';
import { flightBookingETicketPath } from '@/api/flightBookings';
import { Alert } from '@/components/Alert';
import { Spinner } from '@/components/Spinner';
import { toFriendlyError, type FriendlyError } from '@/lib/apiError';
import { downloadPdf, PRINTABLE_PDF_LABEL } from '@/lib/pdfDownload';
import { shownTheme } from '@/lib/theme';
import styles from './flight-bookings.module.css';

/**
 * FLT-23: downloads the e-ticket. The main button asks for the theme the traveller sees (a dark site gives a dark
 * e-ticket); the small link under it always asks for the light, printable one.
 */
export function FlightETicketDownload({ id, bookingReference }: { id: string; bookingReference: string }) {
  const [busy, setBusy] = useState<'shown' | 'light' | null>(null);
  const [error, setError] = useState<{ failure: FriendlyError; kind: 'shown' | 'light' } | null>(null);

  async function downloadETicket(kind: 'shown' | 'light') {
    setError(null);
    setBusy(kind);
    try {
      await downloadPdf(flightBookingETicketPath(id), kind === 'light' ? 'light' : shownTheme(), `e-ticket-${bookingReference}.pdf`);
    } catch (failure) {
      setError({ failure: toFriendlyError(failure), kind });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.eticketDownload}>
      <button
        type="button"
        className={`btn btn-primary ${styles.eticketAction}`}
        onClick={() => void downloadETicket('shown')}
        disabled={busy !== null}
        aria-busy={busy === 'shown'}
      >
        {busy === 'shown' ? (
          <>
            <Spinner size="sm" label="Downloading e-ticket" /> Preparing e-ticket…
          </>
        ) : 'Download e-ticket (PDF)'}
      </button>
      <button
        type="button"
        className={`btn btn-sm btn-link ${styles.eticketPrintable}`}
        onClick={() => void downloadETicket('light')}
        disabled={busy !== null}
        aria-busy={busy === 'light' || undefined}
      >
        {busy === 'light' ? <Spinner size="sm" label="Preparing printable e-ticket" /> : null}
        {PRINTABLE_PDF_LABEL}
      </button>
      {error ? (
        <Alert
          variant="error"
          title="We couldn’t download your e-ticket"
          hint={error.failure.hint}
          onRetry={error.failure.retryable && busy === null ? () => void downloadETicket(error.kind) : undefined}
          retryLabel="Retry download"
        >
          {error.failure.message}
        </Alert>
      ) : null}
    </div>
  );
}
