import { formatMoney } from '../payments/money/money.util';
import {
  contentLeft,
  contentWidth,
  createPdf,
  drawFacts,
  drawHeaderBand,
  drawParagraph,
  drawSectionHeading,
  drawTable,
  drawText,
  ensureSpace,
  finishPdf,
  FONT_BOLD,
  FONT_REGULAR,
  formatDayDate,
  formatShortDate,
  measureText,
  PDF_BRAND_NAME,
  pdfColors,
  PdfTheme,
  TableRow,
} from '../pdf/pdf-design';
import {
  BudgetSummaryDto,
  INTERCITY_TRANSPORT,
} from './dto/budget-summary.dto';
import { ItineraryDayDto } from './dto/itinerary-day.dto';
import { BudgetCategory } from './schemas/budget.schema';

/** ITN-28: what the PDF of an itinerary shows, with the money already written as text. Built by `toPdfData`. */
export interface PdfActivity {
  name: string;
  description: string;
  time: string | null;
  cost: string | null;
}

export interface PdfDay {
  dayNumber: number;
  date: string;
  cityName: string;
  notes: string;
  activities: PdfActivity[];
  /**
   * What the day costs beyond its activities (budget entries, intercity transport, linked bookings), one entry per
   * currency, so the day's rows add up to its cost. Empty when the activities are the whole cost.
   */
  otherCosts: string[];
  /** The day's cost, one entry per currency that has a cost on it (platform currency first). */
  costs: string[];
}

export interface PdfBudgetBlock {
  currency: string;
  total: string;
  lines: { label: string; amount: string }[];
}

export interface ItineraryPdfData {
  title: string;
  countries: string;
  startDate: string;
  endDate: string | null;
  authorName: string | null;
  days: PdfDay[];
  budget: PdfBudgetBlock[];
  createdOn: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  [BudgetCategory.FOOD]: 'Food',
  [BudgetCategory.ACCOMMODATION]: 'Accommodation',
  [BudgetCategory.IN_CITY_TRANSPORT]: 'In-city transport',
  [BudgetCategory.ACTIVITIES]: 'Activities',
  [INTERCITY_TRANSPORT]: 'Intercity transport',
};

/**
 * Puts the days, the activities and the budget summary of an itinerary into the shape the PDF shows. Pure: the
 * caller decides which itinerary may be exported and which budget it gets (the owner's includes linked bookings,
 * the public view's does not), so this never reads a database.
 */
export function toPdfData(input: {
  title: string;
  countryCodes: string[];
  startDate: string;
  authorName: string | null;
  days: ItineraryDayDto[];
  summary: BudgetSummaryDto;
  cityNames: Map<string, string>;
  now: Date;
}): ItineraryPdfData {
  const { summary } = input;
  return {
    title: input.title,
    countries: input.countryCodes.join(', '),
    startDate: input.startDate,
    endDate:
      input.days.length > 0 ? input.days[input.days.length - 1].date : null,
    authorName: input.authorName,
    days: input.days.map((day) => ({
      dayNumber: day.dayNumber,
      date: day.date,
      cityName: input.cityNames.get(day.cityId) ?? day.cityId,
      notes: day.notes,
      activities: day.activities.map((activity) => ({
        name: activity.name,
        description: activity.description,
        time: activity.time,
        cost:
          activity.costCents === null
            ? null
            : formatMoney(activity.costCents, activity.currency),
      })),
      otherCosts: summary.totals.flatMap((block) => {
        const dayCents =
          block.byDay.find((entry) => entry.dayId === day.id)?.totalCents ?? 0;
        const activityCents = day.activities
          .filter((activity) => activity.costCents !== null && activity.currency === block.currency)
          .reduce((sum, activity) => sum + (activity.costCents ?? 0), 0);
        const other = dayCents - activityCents;
        return other > 0 ? [formatMoney(other, block.currency)] : [];
      }),
      costs: summary.totals.flatMap((block) => {
        const cents =
          block.byDay.find((entry) => entry.dayId === day.id)?.totalCents ?? 0;
        return cents > 0 ? [formatMoney(cents, block.currency)] : [];
      }),
    })),
    budget: summary.totals.map((block) => ({
      currency: block.currency,
      total: formatMoney(block.totalCents, block.currency),
      lines: block.byCategory
        .filter((line) => line.totalCents > 0)
        .map((line) => ({
          label: CATEGORY_LABELS[line.category] ?? line.category,
          amount: formatMoney(line.totalCents, block.currency),
        })),
    })),
    createdOn: input.now.toISOString().slice(0, 10),
  };
}

/** The row label of a day's costs that are not activities. */
export const OTHER_COSTS_LABEL = 'Other planned costs';
const OTHER_COSTS_NOTE = 'Budget entries, transport and linked bookings for this day';

/**
 * Rows of one day: each activity (time, name with its description under it, cost), then one row per currency for
 * the rest of the day's cost, so the rows add up to the cost of the day.
 */
function dayRows(day: PdfDay): TableRow[] {
  return [
    ...day.activities.map((activity) => ({
      cells: [
        { text: activity.time ?? '–', ltr: true },
        { text: activity.name, sub: activity.description.trim() === '' ? undefined : activity.description },
        { text: activity.cost ?? '–', ltr: true },
      ],
    })),
    ...day.otherCosts.map((amount) => ({
      cells: [
        { text: '–', ltr: true },
        { text: OTHER_COSTS_LABEL, sub: OTHER_COSTS_NOTE },
        { text: amount, ltr: true },
      ],
    })),
  ];
}

/** The day's label pill, city and date on one line. */
function drawDayHeader(doc: PDFKit.PDFDocument, day: PdfDay): void {
  const left = contentLeft();
  const width = contentWidth(doc);
  const pillStyle = { font: FONT_BOLD, size: 8.5, color: pdfColors(doc).onPrimary };
  const cityStyle = { font: FONT_BOLD, size: 13, color: pdfColors(doc).text };
  const dateStyle = { font: FONT_REGULAR, size: 10, color: pdfColors(doc).muted };
  const label = `DAY ${day.dayNumber}`;
  const date = formatDayDate(day.date);

  doc.font(pillStyle.font).fontSize(pillStyle.size);
  const pillWidth = doc.widthOfString(label) + 16;
  doc.font(dateStyle.font).fontSize(dateStyle.size);
  const dateWidth = doc.widthOfString(date);
  const cityX = left + pillWidth + 10;
  const cityWidth = width - pillWidth - 10 - dateWidth - 12;

  // Keep the header with the start of what follows it.
  ensureSpace(doc, 26 + 60);
  const top = doc.y;
  doc.save().roundedRect(left, top, pillWidth, 18, 9).fill(pdfColors(doc).primary).restore();
  drawText(doc, label, pillStyle, { x: left, y: top + 4.5, width: pillWidth, align: 'center' });
  const cityHeight = drawText(doc, day.cityName, cityStyle, { x: cityX, y: top + 0.5, width: cityWidth, align: 'left' });
  drawText(doc, date, dateStyle, { x: left + width - dateWidth, y: top + 3, width: dateWidth, align: 'right' });
  doc.y = top + Math.max(18, cityHeight) + 10;
}

/**
 * ITN-28: draws the itinerary as a designed A4 document (shared PDF design): a header band with the title, dates
 * and author, a row of key facts, one section per day with its notes and an activities table, and the budget
 * summary per currency. Every page has the platform footer with "Page X of Y". Built in memory only.
 */
export function renderPdf(data: ItineraryPdfData, theme: PdfTheme = 'light'): Promise<Buffer> {
  const { doc, finished } = createPdf(data.title || 'Itinerary', theme);
  try {
    const dayCount = data.days.length;
    const dates =
      data.endDate === null
        ? `From ${formatShortDate(data.startDate)}`
        : `${formatShortDate(data.startDate)} – ${formatShortDate(data.endDate)}`;

    drawHeaderBand(doc, {
      kicker: 'TRAVEL ITINERARY',
      title: data.title,
      subtitles: [
        `${dates}  ·  ${dayCount} ${dayCount === 1 ? 'day' : 'days'}`,
        ...(data.authorName === null ? [] : [`By ${data.authorName}`]),
      ],
    });

    drawFacts(doc, [
      { label: 'Countries', value: data.countries || '–' },
      { label: 'Dates', value: dates },
      { label: 'Days', value: String(dayCount) },
      { label: 'Total budget', value: data.budget.length === 0 ? '–' : data.budget.map((block) => block.total).join('\n') },
    ]);

    drawSectionHeading(doc, 'Day by day');
    if (dayCount === 0) {
      drawParagraph(doc, 'No days have been planned yet.', { size: 10.5, color: pdfColors(doc).muted });
    }
    for (const day of data.days) {
      drawDayHeader(doc, day);
      if (day.notes.trim() !== '') drawParagraph(doc, day.notes, { size: 10, color: pdfColors(doc).text }, 8);
      if (day.activities.length === 0) {
        drawParagraph(doc, 'No activities planned for this day.', { size: 9.5, color: pdfColors(doc).muted });
      }
      const rows = dayRows(day);
      const costStyle = { font: FONT_BOLD, size: 9.5, color: pdfColors(doc).text };
      const costText = `Cost of the day: ${day.costs.join(', ')}`;
      // Reserved in full: the check before drawing the cost line below then never starts a page of its own.
      const costHeight = day.costs.length > 0 ? measureText(doc, costText, costStyle, contentWidth(doc)) : 0;
      if (rows.length > 0) {
        drawTable(
          doc,
          [
            { header: 'Time', weight: 1.1 },
            { header: 'Activity', weight: 5 },
            { header: 'Cost', weight: 1.9, align: 'right' },
          ],
          rows,
          // Keep "Cost of the day" on the page of the table's last row (review nit after #334).
          costHeight,
        );
      }
      if (day.costs.length > 0) {
        ensureSpace(doc, measureText(doc, costText, costStyle, contentWidth(doc)));
        doc.y += drawText(doc, costText, costStyle, { x: contentLeft(), y: doc.y - 4, width: contentWidth(doc), align: 'right' });
      }
      doc.y += 16;
    }

    drawSectionHeading(doc, 'Budget summary');
    if (data.budget.length === 0) {
      drawParagraph(doc, 'No costs have been planned yet.', { size: 10.5, color: pdfColors(doc).muted });
    }
    for (const block of data.budget) {
      drawTable(
        doc,
        [
          { header: `Category (${block.currency})`, weight: 3 },
          { header: 'Amount', weight: 1.4, align: 'right' },
        ],
        [
          ...block.lines.map((line) => ({ cells: [line.label, { text: line.amount, ltr: true }] })),
          { cells: [`Total (${block.currency})`, { text: block.total, ltr: true }], bold: true },
        ],
      );
    }

    finishPdf(doc, `${PDF_BRAND_NAME}  ·  Created on ${formatShortDate(data.createdOn)}`);
  } catch (error) {
    doc.emit('error', error);
  }
  return finished;
}

/** A safe attachment name made from the title: ASCII letters and digits only, at most 40 of them. */
export function pdfFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug === '' ? 'itinerary.pdf' : `itinerary-${slug}.pdf`;
}
