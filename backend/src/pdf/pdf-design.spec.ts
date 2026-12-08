import { pdfPageCount, pdfText } from '../../test/helpers/pdf-text';
import {
  createPdf,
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
  });
});
