'use client';

import { useState } from 'react';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { apiFile } from '@/lib/api';
import { toFriendlyError } from '@/lib/apiError';
import { itineraryPath } from '../api';

/**
 * ITN-28: downloads the itinerary as a PDF. The file is made by the backend for each request; the browser
 * keeps the name the server gives it. A failure is told in a message and the button can be used again.
 */
export function ItineraryPdfButton({ id }: { id: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const { blob, filename } = await apiFile(`${itineraryPath(id)}/pdf`);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename ?? 'itinerary.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    } catch (failure) {
      const { message, hint } = toFriendlyError(failure);
      toast.error(`We couldn’t download the PDF. ${message} ${hint}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn" onClick={() => void download()} disabled={busy} aria-busy={busy || undefined}>
      {busy ? (
        <>
          <Spinner size="sm" label="Preparing PDF" /> Preparing PDF…
        </>
      ) : (
        'Download PDF'
      )}
    </button>
  );
}
