'use client';

import { useFriendlyError } from '@/lib/useFriendlyError';
import { usePhrase } from '@/i18n/phrases';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Spinner } from '@/components/Spinner';
import { useToast } from '@/components/ToastProvider';
import { downloadPdf, PRINTABLE_PDF_LABEL } from '@/lib/pdfDownload';
import { shownTheme } from '@/lib/theme';
import { ITINERARIES_PATH, itineraryPath } from '../api';

/**
 * ITN-28: downloads the itinerary as a PDF. The file is made by the backend for each request; the browser
 * keeps the name the server gives it. The main button asks for the theme the visitor sees (a dark site gives a
 * dark PDF); the small link next to it always asks for the light, printable one. A failure is told in a message
 * and the buttons can be used again.
 * On a public itinerary (/explore/[id], row 30) `publicView` asks the public address, which guests may use too.
 */
export function ItineraryPdfButton({ id, publicView = false }: { id: string; publicView?: boolean }) {
  const toFriendlyError = useFriendlyError();
  const p = usePhrase();
  const t = useTranslations('itineraryPdfButton');
  const toast = useToast();
  const [busy, setBusy] = useState<'shown' | 'light' | null>(null);

  async function download(kind: 'shown' | 'light') {
    if (busy) return;
    setBusy(kind);
    try {
      const path = publicView ? `${ITINERARIES_PATH}/public/${encodeURIComponent(id)}/pdf` : `${itineraryPath(id)}/pdf`;
      await downloadPdf(path, kind === 'light' ? 'light' : shownTheme(), 'itinerary.pdf');
    } catch (failure) {
      const { message, hint } = toFriendlyError(failure);
      toast.error(t('weCouldntDownloadThePdfMessage', { message, hint }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <span className="pdf-actions">
      <button
        type="button"
        className="btn"
        onClick={() => void download('shown')}
        disabled={busy !== null}
        aria-busy={busy === 'shown' || undefined}
      >
        {busy === 'shown' ? (
          <>
            <Spinner size="sm" label={t('preparingPdf2')} /> {t('preparingPdf')}
          </>
        ) : (
          t('downloadPdf')
        )}
      </button>
      <button
        type="button"
        className="btn btn-sm btn-link"
        onClick={() => void download('light')}
        disabled={busy !== null}
        aria-busy={busy === 'light' || undefined}
      >
        {busy === 'light' ? <Spinner size="sm" label={t('preparingPrintablePdf')} /> : null}
        {p(PRINTABLE_PDF_LABEL)}
      </button>
    </span>
  );
}
