import { describe, expect, it } from 'vitest';
import { PRINTABLE_PDF_LABEL, withPdfTheme } from './pdfDownload';

describe('PDF downloads in the site theme', () => {
  it('adds the theme to the address, after any query it already has', () => {
    expect(withPdfTheme('/api/itineraries/a1/pdf', 'dark')).toBe('/api/itineraries/a1/pdf?theme=dark');
    expect(withPdfTheme('/api/x/pdf?lang=en', 'light')).toBe('/api/x/pdf?lang=en&theme=light');
  });

  it('names the printable version plainly', () => {
    expect(PRINTABLE_PDF_LABEL).toBe('Printable version (light)');
  });
});
