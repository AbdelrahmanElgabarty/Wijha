import { pdfPageCount, pdfPageFills, pdfText } from '../../test/helpers/pdf-text';
import {
  createPdf,
  PDF_PALETTES,
  pdfColors,
  toPdfTheme,
  drawFacts,
  drawHeaderBand,
  drawTable,
  finishPdf,
  formatDayDate,
  formatShortDate,
  printable,
} from './pdf-design';

describe('shared PDF design', () => {
  it('formats calendar dates in UTC, whatever the server time zone', () => {
    expect(formatDayDate('2026-12-20')).toBe('Sun, 20 Dec 2026');
    expect(formatShortDate('2026-01-05')).toBe('5 Jan 2026');
    expect(formatShortDate('not a date')).toBe('not a date');
  });

  it('turns control characters into spaces and keeps everything else', () => {
    expect(printable('a\u0007b\u0085c é ✈')).toBe('a b c é ✈');
  });

  it('draws a band, facts and a table, and numbers every page in the footer', async () => {
    const { doc, finished } = createPdf('Sample');
    drawHeaderBand(doc, { kicker: 'SAMPLE', title: 'A designed document', subtitles: ['Subtitle'] });
    drawFacts(doc, [
      { label: 'One', value: '1' },
      { label: 'Two', value: '2' },
    ]);
    drawTable(
      doc,
      [
        { header: 'Name', weight: 3 },
        { header: 'Amount', weight: 1, align: 'right' },
      ],
      Array.from({ length: 80 }, (_, i) => ({ cells: [`Row ${i + 1}`, `${i}.00 USD`] })),
    );
    finishPdf(doc, 'Footer text');
    const buffer = await finished;
    const pages = pdfPageCount(buffer);
    expect(pages).toBeGreaterThan(1);
    const text = pdfText(buffer);
    expect(text).toContain('A designed document');
    expect(text).toContain('Row 80');
    for (let page = 1; page <= pages; page += 1) expect(text).toContain(`Page ${page} of ${pages}`);
    expect(text.split('\n').filter((line) => line === 'Footer text')).toHaveLength(pages);
    expect(text.split('\n').filter((line) => line === 'NAME')).toHaveLength(pages); // header row on every page
    expect(pdfPageFills(buffer)).toEqual([]); // light: white pages, nothing painted
  });

  it('reads the theme leniently: only "dark" is dark', () => {
    expect(toPdfTheme('dark')).toBe('dark');
    expect(toPdfTheme('light')).toBe('light');
    expect(toPdfTheme(undefined)).toBe('light');
    expect(toPdfTheme('DARK')).toBe('light');
    expect(toPdfTheme(['dark'])).toBe('light');
  });

  it('a dark document paints the dark page colour on every page, page breaks included, and its text still extracts', async () => {
    const { doc, finished } = createPdf('Dark sample', 'dark');
    expect(pdfColors(doc)).toBe(PDF_PALETTES.dark);
    drawHeaderBand(doc, { kicker: 'SAMPLE', title: 'A dark document', subtitles: [] });
    drawTable(
      doc,
      [{ header: 'Name', weight: 1 }],
      Array.from({ length: 80 }, (_, i) => ({ cells: [`Row ${i + 1}`] })),
    );
    finishPdf(doc, 'Footer text');
    const buffer = await finished;
    const pages = pdfPageCount(buffer);
    expect(pages).toBeGreaterThan(1);
    expect(pdfPageFills(buffer)).toEqual(Array.from({ length: pages }, () => '#171614'));
    const text = pdfText(buffer);
    expect(text).toContain('A dark document');
    expect(text).toContain('Row 80');
    expect(text).toContain(`Page ${pages} of ${pages}`);
  });

  it('the dark palette is the site dark theme and keeps every colour the light one has', () => {
    expect(Object.keys(PDF_PALETTES.dark).sort()).toEqual(Object.keys(PDF_PALETTES.light).sort());
    // The site's dark theme (globals.css): --background, --foreground, --muted, --primary, --on-primary, --primary-text.
    expect(PDF_PALETTES.dark).toMatchObject({
      page: '#171614',
      text: '#ece8e0',
      muted: '#a8a196',
      primary: '#88b9c3',
      onPrimary: '#0f2024',
      accentText: '#94c2cb',
      primarySoft: '#1d2e31',
      border: '#36332e',
      shade: '#282622',
    });
  });
});
