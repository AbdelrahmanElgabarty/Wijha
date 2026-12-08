import { apiFile } from '@/lib/api';

export type PdfTheme = 'light' | 'dark';

/** The label of the secondary link next to every PDF download: always the light, printer-friendly version. */
export const PRINTABLE_PDF_LABEL = 'Printable version (light)';

/** Adds `theme` to a PDF address, so the backend draws the PDF in that look (light when it is left out). */
export function withPdfTheme(path: string, theme: PdfTheme): string {
  return `${path}${path.includes('?') ? '&' : '?'}theme=${theme}`;
}

/**
 * Fetches a PDF in the given theme and saves it under the name the server gives (or `fallbackName`). Errors are
 * thrown to the caller, which shows them its own way.
 */
export async function downloadPdf(path: string, theme: PdfTheme, fallbackName: string): Promise<void> {
  const { blob, filename } = await apiFile(withPdfTheme(path, theme));
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename ?? fallbackName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}
