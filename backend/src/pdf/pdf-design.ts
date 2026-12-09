import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import { hasRtl, isRtlParagraph, tokenize, visualOrder, wrapTokens } from './pdf-bidi';

/**
 * The shared look of every PDF the platform makes (Ahmed, 2026-12-08: "make a format for the pdfs"): A4, DejaVu Sans,
 * the app's teal accent, a coloured header band with the document's title, small "fact" boxes, tables with a header
 * row that repeats on each page, and a footer with the platform name and "Page X of Y" on every page.
 *
 * Text that contains Arabic (or another right-to-left script) goes through the bidi layout in pdf-bidi.ts, because
 * pdfkit joins Arabic letters but does not order mixed text. Characters the font cannot draw become "?".
 *
 * Every PDF comes in the site's light or dark theme (Ahmed, 2026-12-09: a dark site gives a dark PDF). The theme is
 * chosen when the document is created; drawing code reads its colours with `pdfColors(doc)`. A dark document paints
 * its background on every page, including pages added by a page break.
 */

export const PDF_BRAND_NAME = 'Travel Planning and Booking Platform';

export type PdfTheme = 'light' | 'dark';
export const PDF_THEMES: readonly PdfTheme[] = ['light', 'dark'];

export interface PdfPalette {
  /** The page itself. */
  page: string;
  primary: string;
  /** The accent as text (large route codes): the brand teal on white, a light teal on the dark page. */
  accentText: string;
  primarySoft: string;
  onPrimary: string;
  onPrimaryMuted: string;
  text: string;
  muted: string;
  border: string;
  shade: string;
}

/**
 * The site's two themes, from frontend globals.css: page = --background (white in light, for printing), primary =
 * --primary, onPrimary = --on-primary, accentText = --primary-text, primarySoft = --primary-soft, text =
 * --foreground, muted = --muted, border = --border, shade = --surface-2 (dark) / --background (light).
 * onPrimaryMuted is the only colour without a CSS variable: the softer text on the header band.
 */
export const PDF_PALETTES: Record<PdfTheme, PdfPalette> = {
  light: {
    page: '#ffffff',
    primary: '#2d6370',
    accentText: '#2d6370',
    primarySoft: '#dde8e8',
    onPrimary: '#ffffff',
    onPrimaryMuted: '#cfe0e2',
    text: '#22232a',
    muted: '#5a5b63',
    border: '#dfdbd0',
    shade: '#f5f3ee',
  },
  dark: {
    page: '#171614',
    primary: '#88b9c3',
    accentText: '#94c2cb',
    primarySoft: '#1d2e31',
    onPrimary: '#0f2024',
    onPrimaryMuted: '#1d3a41',
    text: '#ece8e0',
    muted: '#a8a196',
    border: '#36332e',
    shade: '#282622',
  },
};

const palettes = new WeakMap<PDFKit.PDFDocument, PdfPalette>();

/** The colours of this document's theme (light for a document made elsewhere). */
export function pdfColors(doc: PDFKit.PDFDocument): PdfPalette {
  return palettes.get(doc) ?? PDF_PALETTES.light;
}

/** Anything but "dark" is light, so a missing or unknown value never fails a download. */
export function toPdfTheme(value: unknown): PdfTheme {
  return value === 'dark' ? 'dark' : 'light';
}

/** DejaVu Sans (free to embed; Latin, Cyrillic, Greek, Arabic, symbols). pdfkit embeds only the glyphs a document uses. */
const FONT_DIRECTORY = join(dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');
export const FONT_REGULAR = 'Sans';
export const FONT_BOLD = 'Sans-Bold';

export const PAGE_MARGIN = 50;
/** Room kept free at the bottom of each page for the footer. */
const FOOTER_SPACE = 36;

export interface TextStyle {
  font?: string;
  size: number;
  color?: string;
}

/** Joiners and variation selectors only change how neighbouring characters look; the font cannot use them. */
const INVISIBLE = /\u200b|\u200c|\u200d|\u2060|[\ufe00-\ufe0f]/g;
const DIRECTION_MARKS = /[\u200e\u200f\u061c]/g;

/** Control characters cannot be drawn; everything else is kept. */
export function printable(text: string): string {
  return [...text]
    .map((char) => {
      const code = char.codePointAt(0) as number;
      return code < 0x20 || (code >= 0x7f && code <= 0x9f) ? ' ' : char;
    })
    .join('');
}

interface FontFile {
  hasGlyphForCodePoint(codePoint: number): boolean;
}

/** Characters the current font has no glyph for (Chinese, Japanese, Korean, emoji) become "?" instead of an empty box. */
function drawableText(doc: PDFKit.PDFDocument, text: string, keepMarks: boolean): string {
  const font = (doc as unknown as { _font: { font: FontFile } })._font.font;
  const withoutInvisible = printable(text).replace(INVISIBLE, '');
  return [...(keepMarks ? withoutInvisible : withoutInvisible.replace(DIRECTION_MARKS, ''))]
    .map((char) =>
      /\s/.test(char) || '\u200e\u200f\u061c'.includes(char) || font.hasGlyphForCodePoint(char.codePointAt(0) as number)
        ? char
        : '?',
    )
    .join('');
}

function applyStyle(doc: PDFKit.PDFDocument, style: TextStyle): void {
  doc.font(style.font ?? FONT_REGULAR).fontSize(style.size).fillColor(style.color ?? pdfColors(doc).text);
}

/** The lines a right-to-left (or mixed) text breaks into within `width`, each already in visual order. */
function bidiLines(doc: PDFKit.PDFDocument, text: string, width: number, forceLtr: boolean) {
  const rtl = !forceLtr && isRtlParagraph(text);
  const widthOf = (value: string) => doc.widthOfString(value);
  return {
    rtl,
    lines: wrapTokens(tokenize(text, !rtl), width, widthOf).map((tokens) => {
      const visual = visualOrder(tokens);
      return { visual, width: visual.reduce((sum, token) => sum + widthOf(token.text), 0) };
    }),
  };
}

export interface TextBox {
  x: number;
  y: number;
  width: number;
  align?: 'left' | 'right' | 'center';
  /** Lay the line out left to right even if it starts with Arabic (lines the app composes itself). */
  ltr?: boolean;
}

/** How tall `text` is in `style` within `width`, without drawing it. */
export function measureText(doc: PDFKit.PDFDocument, text: string, style: TextStyle, width: number, ltr = false): number {
  applyStyle(doc, style);
  if (text === '') return 0;
  if (hasRtl(text)) {
    const drawable = drawableText(doc, text, true);
    return bidiLines(doc, drawable, width, ltr).lines.length * doc.currentLineHeight(true);
  }
  return doc.heightOfString(drawableText(doc, text, false), { width });
}

/**
 * Draws text inside a box at a fixed position and returns its height. Never starts a new page by itself: callers
 * reserve the space first (ensureSpace). Right-to-left paragraphs are right-aligned unless `align` says otherwise.
 */
export function drawText(doc: PDFKit.PDFDocument, text: string, style: TextStyle, box: TextBox): number {
  const { x: startX, y: startY } = doc;
  try {
    return drawTextAt(doc, text, style, box);
  } finally {
    // The caller owns the position: drawing a box never moves doc.x / doc.y.
    doc.x = startX;
    doc.y = startY;
  }
}

function drawTextAt(doc: PDFKit.PDFDocument, text: string, style: TextStyle, box: TextBox): number {
  applyStyle(doc, style);
  if (text === '') return 0;
  if (!hasRtl(text)) {
    const drawable = drawableText(doc, text, false);
    const height = doc.heightOfString(drawable, { width: box.width });
    doc.text(drawable, box.x, box.y, { width: box.width, align: box.align ?? 'left', lineBreak: true });
    return height;
  }
  const drawable = drawableText(doc, text, true);
  const { rtl, lines } = bidiLines(doc, drawable, box.width, box.ltr ?? false);
  const lineHeight = doc.currentLineHeight(true);
  const align = box.align ?? (rtl ? 'right' : 'left');
  lines.forEach((line, index) => {
    const top = box.y + index * lineHeight;
    let x =
      align === 'right' ? box.x + box.width - line.width : align === 'center' ? box.x + (box.width - line.width) / 2 : box.x;
    for (const token of line.visual) {
      doc.text(token.text, x, top, { lineBreak: false });
      x += doc.widthOfString(token.text);
    }
  });
  return lines.length * lineHeight;
}

export function contentLeft(): number {
  return PAGE_MARGIN;
}

export function contentWidth(doc: PDFKit.PDFDocument): number {
  return doc.page.width - PAGE_MARGIN * 2;
}

function bottomLimit(doc: PDFKit.PDFDocument): number {
  return doc.page.height - PAGE_MARGIN - FOOTER_SPACE;
}

/** Starts a new page when fewer than `height` points are left above the footer. Returns true when it did. */
export function ensureSpace(doc: PDFKit.PDFDocument, height: number): boolean {
  if (doc.y + height <= bottomLimit(doc)) return false;
  doc.addPage();
  doc.y = PAGE_MARGIN;
  return true;
}

/** Fills the whole page with the theme's page colour (a white page needs nothing). Leaves doc.x / doc.y alone. */
function paintPage(doc: PDFKit.PDFDocument): void {
  const { page } = pdfColors(doc);
  if (page.toLowerCase() === '#ffffff') return;
  doc.save().rect(0, 0, doc.page.width, doc.page.height).fill(page).restore();
}

/** A new A4 document with the shared fonts, collecting its bytes in memory (nothing is written to disk). */
export function createPdf(title: string, theme: PdfTheme = 'light'): { doc: PDFKit.PDFDocument; finished: Promise<Buffer> } {
  const doc = new PDFDocument({
    size: 'A4',
    margin: PAGE_MARGIN,
    bufferPages: true, // the footer's "Page X of Y" is written once every page exists
    info: { Title: printable(title).replace(DIRECTION_MARKS, ''), Author: PDF_BRAND_NAME },
  });
  doc.registerFont(FONT_REGULAR, join(FONT_DIRECTORY, 'DejaVuSans.ttf'));
  doc.registerFont(FONT_BOLD, join(FONT_DIRECTORY, 'DejaVuSans-Bold.ttf'));
  palettes.set(doc, PDF_PALETTES[theme]);
  // The first page already exists; every later one (page breaks included) is painted as it is added.
  paintPage(doc);
  doc.on('pageAdded', () => paintPage(doc));
  const chunks: Buffer[] = [];
  const finished = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  return { doc, finished };
}

/**
 * The coloured band across the top of the first page: a small label (e.g. "TRAVEL ITINERARY"), the title and up to
 * a few subtitle lines. Leaves doc.y just under the band.
 */
export function drawHeaderBand(
  doc: PDFKit.PDFDocument,
  content: { kicker: string; title: string; subtitles: string[] },
): void {
  const left = contentLeft();
  const width = contentWidth(doc);
  const kicker = { font: FONT_BOLD, size: 9, color: pdfColors(doc).onPrimaryMuted };
  const title = { font: FONT_BOLD, size: 24, color: pdfColors(doc).onPrimary };
  const subtitle = { font: FONT_REGULAR, size: 11, color: pdfColors(doc).onPrimaryMuted };
  const brand = { font: FONT_BOLD, size: 9, color: pdfColors(doc).onPrimaryMuted };

  const top = 36;
  let height = top + measureText(doc, content.kicker, kicker, width) + 6 + measureText(doc, content.title, title, width) + 8;
  for (const line of content.subtitles) height += measureText(doc, line, subtitle, width) + 2;
  height += 24;

  doc.save().rect(0, 0, doc.page.width, height).fill(pdfColors(doc).primary).restore();
  // The platform name, top right, small.
  drawText(doc, PDF_BRAND_NAME, brand, { x: left, y: 18, width, align: 'right' });

  let y = top;
  y += drawText(doc, content.kicker, kicker, { x: left, y, width }) + 6;
  y += drawText(doc, content.title, title, { x: left, y, width }) + 8;
  for (const line of content.subtitles) y += drawText(doc, line, subtitle, { x: left, y, width }) + 2;
  doc.x = left;
  doc.y = height + 20;
}

/** A row of small shaded boxes, each a label over a value (e.g. DAYS / 7). */
export function drawFacts(doc: PDFKit.PDFDocument, facts: { label: string; value: string }[]): void {
  if (facts.length === 0) return;
  const left = contentLeft();
  const gap = 10;
  const boxWidth = (contentWidth(doc) - gap * (facts.length - 1)) / facts.length;
  const pad = 10;
  const label = { font: FONT_BOLD, size: 7.5, color: pdfColors(doc).muted };
  const value = { font: FONT_BOLD, size: 11, color: pdfColors(doc).text };
  const inner = boxWidth - pad * 2;
  const height =
    pad * 2 +
    Math.max(...facts.map((fact) => measureText(doc, fact.label.toUpperCase(), label, inner) + 3 + measureText(doc, fact.value, value, inner)));
  ensureSpace(doc, height);
  const top = doc.y;
  facts.forEach((fact, index) => {
    const x = left + index * (boxWidth + gap);
    doc.save().roundedRect(x, top, boxWidth, height, 4).fill(pdfColors(doc).shade).restore();
    const labelHeight = drawText(doc, fact.label.toUpperCase(), label, { x: x + pad, y: top + pad, width: inner });
    drawText(doc, fact.value, value, { x: x + pad, y: top + pad + labelHeight + 3, width: inner });
  });
  doc.x = left;
  doc.y = top + height + 18;
}

/** A section title with a short accent rule under it. Moves to a new page when the section would start at the bottom. */
export function drawSectionHeading(doc: PDFKit.PDFDocument, text: string, keepWithNext = 60): void {
  const style = { font: FONT_BOLD, size: 15, color: pdfColors(doc).text };
  const width = contentWidth(doc);
  ensureSpace(doc, measureText(doc, text, style, width) + 10 + keepWithNext);
  const left = contentLeft();
  const height = drawText(doc, text, style, { x: left, y: doc.y, width });
  doc.save().rect(left, doc.y + height + 3, 36, 2.5).fill(pdfColors(doc).primary).restore();
  doc.x = left;
  doc.y += height + 14;
}

/** A paragraph across the content width. Long paragraphs are split across pages line by line. */
export function drawParagraph(doc: PDFKit.PDFDocument, text: string, style: TextStyle, spaceAfter = 6): void {
  const width = contentWidth(doc);
  for (const part of text.split(/\r?\n/)) {
    if (part.trim() === '') {
      doc.y += 4;
      continue;
    }
    const height = measureText(doc, part, style, width);
    if (height > bottomLimit(doc) - PAGE_MARGIN) {
      // Taller than a page: let pdfkit flow it (only possible for very long left-to-right notes).
      ensureSpace(doc, doc.currentLineHeight(true));
      applyStyle(doc, style);
      doc.text(drawableText(doc, part, false), contentLeft(), doc.y, { width });
      continue;
    }
    ensureSpace(doc, height);
    doc.y += drawText(doc, part, style, { x: contentLeft(), y: doc.y, width });
  }
  doc.x = contentLeft();
  doc.y += spaceAfter;
}

export interface TableColumn {
  header: string;
  /** A share of the content width; the shares of all columns are scaled to fill it. */
  weight: number;
  align?: 'left' | 'right';
}

/** One cell: main text, an optional smaller muted line under it, and bold for total rows. */
export interface TableCell {
  text: string;
  sub?: string;
  /** Lay out left to right (app-composed lines such as a time or an amount). */
  ltr?: boolean;
}

export interface TableRow {
  cells: (TableCell | string)[];
  bold?: boolean;
}

const CELL_PAD_X = 8;
const CELL_PAD_Y = 6;
/** Space left under a table. */
const TABLE_GAP = 10;

/** A table with a shaded header row (repeated after a page break), hairlines between rows and right-aligned amounts. */
export function drawTable(
  doc: PDFKit.PDFDocument,
  columns: TableColumn[],
  rows: TableRow[],
  /** Height of what is drawn right under the table (such as a total line) that must stay on the page of the last row. */
  keepWithLast = 0,
): void {
  const left = contentLeft();
  const total = columns.reduce((sum, column) => sum + column.weight, 0);
  const widths = columns.map((column) => (contentWidth(doc) * column.weight) / total);
  const headerStyle = { font: FONT_BOLD, size: 8, color: pdfColors(doc).muted };
  const cellStyle = (bold: boolean) => ({ font: bold ? FONT_BOLD : FONT_REGULAR, size: 10, color: pdfColors(doc).text });
  const subStyle = { font: FONT_REGULAR, size: 8.5, color: pdfColors(doc).muted };
  const cellOf = (cell: TableCell | string): TableCell => (typeof cell === 'string' ? { text: cell } : cell);

  const headerHeight =
    CELL_PAD_Y * 2 + Math.max(...columns.map((c, i) => measureText(doc, c.header.toUpperCase(), headerStyle, widths[i] - CELL_PAD_X * 2)));
  const drawHeader = () => {
    const top = doc.y;
    doc.save().rect(left, top, contentWidth(doc), headerHeight).fill(pdfColors(doc).primarySoft).restore();
    let x = left;
    columns.forEach((column, i) => {
      drawText(doc, column.header.toUpperCase(), headerStyle, {
        x: x + CELL_PAD_X,
        y: top + CELL_PAD_Y,
        width: widths[i] - CELL_PAD_X * 2,
        align: column.align ?? 'left',
      });
      x += widths[i];
    });
    doc.y = top + headerHeight;
  };

  const rowHeight = (row: TableRow) =>
    CELL_PAD_Y * 2 +
    Math.max(
      ...row.cells.map((raw, i) => {
        const cell = cellOf(raw);
        const inner = widths[i] - CELL_PAD_X * 2;
        const main = measureText(doc, cell.text, cellStyle(!!row.bold), inner, cell.ltr);
        return cell.sub ? main + 2 + measureText(doc, cell.sub, subStyle, inner) : main;
      }),
    );

  // The table ends 10pt under its last row; whatever is kept with the last row comes after that.
  const tail = (index: number) => (index === rows.length - 1 && keepWithLast > 0 ? TABLE_GAP + keepWithLast : 0);
  ensureSpace(doc, headerHeight + (rows[0] ? rowHeight(rows[0]) + tail(0) : 0));
  drawHeader();
  for (const [index, row] of rows.entries()) {
    const height = rowHeight(row);
    // Before the last row, check that it and what follows it both fit; if not, both start the next page.
    if (ensureSpace(doc, height + tail(index))) drawHeader();
    const top = doc.y;
    if (row.bold) doc.save().rect(left, top, contentWidth(doc), 1).fill(pdfColors(doc).text).restore();
    let x = left;
    row.cells.forEach((raw, i) => {
      const cell = cellOf(raw);
      const box = {
        x: x + CELL_PAD_X,
        width: widths[i] - CELL_PAD_X * 2,
        align: columns[i].align ?? 'left',
        ltr: cell.ltr,
      } as const;
      const main = drawText(doc, cell.text, cellStyle(!!row.bold), { ...box, y: top + CELL_PAD_Y });
      if (cell.sub) drawText(doc, cell.sub, subStyle, { ...box, y: top + CELL_PAD_Y + main + 2 });
      x += widths[i];
    });
    doc.y = top + height;
    if (!row.bold) doc.save().rect(left, doc.y - 0.5, contentWidth(doc), 0.5).fill(pdfColors(doc).border).restore();
  }
  doc.x = left;
  doc.y += TABLE_GAP;
}

/**
 * Writes the footer on every page (a hairline, `left` text such as the platform name and date, "Page X of Y" on the
 * right), then ends the document. Call once, after everything else is drawn.
 */
export function finishPdf(doc: PDFKit.PDFDocument, left: string): void {
  const range = doc.bufferedPageRange();
  const style = { font: FONT_REGULAR, size: 8, color: pdfColors(doc).muted };
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing inside the margin must not start another page
    const y = doc.page.height - PAGE_MARGIN + 6;
    const x = contentLeft();
    const width = contentWidth(doc);
    doc.save().rect(x, y - 8, width, 0.5).fill(pdfColors(doc).border).restore();
    const pageLabel = `Page ${index - range.start + 1} of ${range.count}`;
    applyStyle(doc, style);
    const pageWidth = doc.widthOfString(pageLabel);
    drawText(doc, left, style, { x, y, width: width - pageWidth - 20, align: 'left' });
    drawText(doc, pageLabel, style, { x: x + width - pageWidth, y, width: pageWidth, align: 'right' });
    doc.page.margins.bottom = bottomMargin;
  }
  doc.end();
}

/** "2026-12-20" as "Sun 20 Dec 2026" (dates are plain calendar dates, so they are read and written in UTC). */
export function formatDayDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** "2026-12-20" as "20 Dec 2026". */
export function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
