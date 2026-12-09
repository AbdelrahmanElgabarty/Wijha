import { pdfPageCount, pdfPageFills, pdfStreamTexts, pdfText } from '../../test/helpers/pdf-text';
import { BudgetSummaryDto } from './dto/budget-summary.dto';
import { ItineraryDayDto } from './dto/itinerary-day.dto';
import {
  ItineraryPdfData,
  pdfFilename,
  renderPdf,
  OTHER_COSTS_LABEL,
  toPdfData,
} from './itinerary-pdf.document';

const day = (
  dayNumber: number,
  date: string,
  cityId: string,
  extra: Partial<ItineraryDayDto> = {},
): ItineraryDayDto => ({
  id: `day-${dayNumber}`,
  dayNumber,
  date,
  cityId,
  notes: '',
  activities: [],
  ...extra,
});

const activity = (
  name: string,
  time: string | null,
  costCents: number | null,
  currency = 'USD',
  description = '',
) =>
  ({
    id: `a-${name}`,
    itineraryId: 'it',
    dayId: 'day',
    name,
    description,
    time,
    costCents,
    currency,
    images: [],
  }) as unknown as ItineraryDayDto['activities'][number];

const summary = (totals: BudgetSummaryDto['totals']): BudgetSummaryDto => ({
  itineraryId: 'it',
  platformCurrency: 'USD',
  totals,
});

const block = (
  currency: string,
  lines: Record<string, number>,
  byDay: Record<string, number>,
) => ({
  currency,
  totalCents: Object.values(lines).reduce((a, b) => a + b, 0),
  byCategory: Object.entries(lines).map(([category, totalCents]) => ({
    category: category as never,
    totalCents,
  })),
  byDay: Object.entries(byDay).map(([dayId, totalCents], index) => ({
    dayId,
    dayNumber: index + 1,
    date: '2026-12-20',
    totalCents,
  })),
});

const meta = {
  title: 'Two weeks in Egypt',
  countryCodes: ['EG', 'AE'],
  startDate: '2026-12-20',
  authorName: 'Sandbox One',
};
const NOW = new Date('2026-11-19T10:00:00.000Z');

describe('itinerary PDF document (ITN-28)', () => {
  describe('toPdfData', () => {
    it('lists the days with the city name, notes and activities with time and cost', () => {
      const data = toPdfData({
        ...meta,
        days: [
          day(1, '2026-12-20', 'cairo', {
            notes: 'Arrive and rest',
            activities: [
              activity('Pyramids visit', '09:30', 6000, 'USD', 'Morning tour'),
              activity('Walk', null, null),
            ],
          }),
          day(2, '2026-12-21', 'dubai'),
        ],
        summary: summary([]),
        cityNames: new Map([
          ['cairo', 'Cairo'],
          ['dubai', 'Dubai'],
        ]),
        now: NOW,
      });

      expect(data.days.map((d) => [d.dayNumber, d.date, d.cityName])).toEqual([
        [1, '2026-12-20', 'Cairo'],
        [2, '2026-12-21', 'Dubai'],
      ]);
      expect(data.days[0].notes).toBe('Arrive and rest');
      expect(data.days[0].activities).toEqual([
        {
          name: 'Pyramids visit',
          description: 'Morning tour',
          time: '09:30',
          cost: '60.00 USD',
        },
        { name: 'Walk', description: '', time: null, cost: null },
      ]);
      expect(data.endDate).toBe('2026-12-21');
    });

    it('falls back to the city id when the name is unknown and has no end date without days', () => {
      const withUnknown = toPdfData({
        ...meta,
        days: [day(1, '2026-12-20', 'atlantis')],
        summary: summary([]),
        cityNames: new Map(),
        now: NOW,
      });
      expect(withUnknown.days[0].cityName).toBe('atlantis');

      const empty = toPdfData({
        ...meta,
        days: [],
        summary: summary([]),
        cityNames: new Map(),
        now: NOW,
      });
      expect(empty.endDate).toBeNull();
    });

    it('shows each currency of the budget apart, with its non-zero categories and the cost of each day', () => {
      const data = toPdfData({
        ...meta,
        days: [day(1, '2026-12-20', 'cairo'), day(2, '2026-12-21', 'dubai')],
        summary: summary([
          block(
            'USD',
            { ACCOMMODATION: 9000, INTERCITY_TRANSPORT: 30000, FOOD: 0 },
            { 'day-1': 39000, 'day-2': 0 },
          ),
          block('EGP', { FOOD: 2500 }, { 'day-1': 2500, 'day-2': 0 }),
        ]),
        cityNames: new Map(),
        now: NOW,
      });

      expect(data.budget).toEqual([
        {
          currency: 'USD',
          total: '390.00 USD',
          lines: [
            { label: 'Accommodation', amount: '90.00 USD' },
            { label: 'Intercity transport', amount: '300.00 USD' },
          ],
        },
        {
          currency: 'EGP',
          total: '25.00 EGP',
          lines: [{ label: 'Food', amount: '25.00 EGP' }],
        },
      ]);
      expect(data.days[0].costs).toEqual(['390.00 USD', '25.00 EGP']);
      expect(data.days[1].costs).toEqual([]);
      // No activities on these days: the whole day cost is "other" costs, so the rows add up to it.
      expect(data.days[0].otherCosts).toEqual(['390.00 USD', '25.00 EGP']);
      expect(data.days[1].otherCosts).toEqual([]);
    });

    it('lists what the day costs beyond its activities, per currency, so the rows add up to the day', () => {
      const data = toPdfData({
        ...meta,
        days: [
          day(1, '2026-12-20', 'cairo', {
            activities: [activity('Dinner on the Nile', '19:30', 4500), activity('Check-in', '15:00', null)],
          }),
          day(2, '2026-12-21', 'cairo', { activities: [activity('Museum', '10:00', 2000)] }),
        ],
        summary: summary([
          block('USD', { ACTIVITIES: 6500, ACCOMMODATION: 7500 }, { 'day-1': 12000, 'day-2': 2000 }),
          block('AED', { FOOD: 500 }, { 'day-1': 500, 'day-2': 0 }),
        ]),
        cityNames: new Map(),
        now: NOW,
      });
      expect(data.days[0].costs).toEqual(['120.00 USD', '5.00 AED']);
      expect(data.days[0].otherCosts).toEqual(['75.00 USD', '5.00 AED']);
      expect(data.days[1].otherCosts).toEqual([]);
    });
  });

  describe('renderPdf (shared PDF design)', () => {
    const data = (extra: Partial<ItineraryPdfData> = {}): ItineraryPdfData => ({
      ...toPdfData({
        ...meta,
        days: [
          day(1, '2026-12-20', 'cairo', {
            notes: 'Arrive and rest',
            activities: [activity('Pyramids visit', '09:30', 6000, 'USD', 'Guided tour')],
          }),
        ],
        summary: summary([block('USD', { ACTIVITIES: 6000 }, { 'day-1': 6000 })]),
        cityNames: new Map([['cairo', 'Cairo']]),
        now: NOW,
      }),
      ...extra,
    });

    it('shows the other planned costs of a day as a row, so the table adds up to the cost of the day', async () => {
      const text = pdfText(
        await renderPdf(
          data({
            days: [
              {
                dayNumber: 1,
                date: '2026-12-20',
                cityName: 'Cairo',
                notes: '',
                activities: [{ name: 'Dinner on the Nile', description: '', time: '19:30', cost: '45.00 USD' }],
                otherCosts: ['75.00 USD'],
                costs: ['120.00 USD'],
              },
            ],
          }),
        ),
      );
      expect(text).toContain(`${OTHER_COSTS_LABEL}\nBudget entries, transport and linked bookings for this day\n75.00 USD`);
      expect(text).toContain('Cost of the day: 120.00 USD');
    });

    it('makes a real PDF with the header band, the facts, the day, its activities and the budget', async () => {
      const buffer = await renderPdf(data());
      expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
      expect(buffer.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
      const lines = pdfText(buffer).split('\n');
      expect(lines).toEqual(
        expect.arrayContaining([
          'TRAVEL ITINERARY',
          'Two weeks in Egypt',
          '20 Dec 2026 – 20 Dec 2026  ·  1 day',
          'By Sandbox One',
          'COUNTRIES',
          'EG, AE',
          'Day by day',
          'DAY 1',
          'Cairo',
          'Sun, 20 Dec 2026',
          'Arrive and rest',
          '09:30',
          'Pyramids visit',
          'Guided tour',
          '60.00 USD',
          'Cost of the day: 60.00 USD',
          'Budget summary',
          'CATEGORY (USD)',
          'Activities',
          'Total (USD)',
        ]),
      );
    });

    it('puts the platform name, the creation date and "Page X of Y" on every page', async () => {
      const days = Array.from({ length: 30 }, (_, i) =>
        day(i + 1, '2026-12-20', 'cairo', {
          activities: Array.from({ length: 4 }, (_, j) => activity(`Activity ${i + 1}.${j + 1}`, '10:00', 1000)),
        }),
      );
      const buffer = await renderPdf(
        toPdfData({ ...meta, days, summary: summary([]), cityNames: new Map(), now: NOW }),
      );
      const pages = pdfPageCount(buffer);
      expect(pages).toBeGreaterThan(3);
      const text = pdfText(buffer);
      for (let page = 1; page <= pages; page += 1) expect(text).toContain(`Page ${page} of ${pages}`);
      expect(text.split('Travel Planning and Booking Platform  ·  Created on 19 Nov 2026').length - 1).toBe(pages);
      expect(text).toContain('Activity 30.4');
    });

    it('repeats the table header after a page break', async () => {
      const buffer = await renderPdf(
        toPdfData({
          ...meta,
          days: [
            day(1, '2026-12-20', 'cairo', {
              activities: Array.from({ length: 40 }, (_, j) => activity(`Stop ${j + 1}`, '10:00', 100)),
            }),
          ],
          summary: summary([]),
          cityNames: new Map(),
          now: NOW,
        }),
      );
      expect(pdfPageCount(buffer)).toBeGreaterThan(1);
      expect(pdfText(buffer).split('\n').filter((line) => line === 'ACTIVITY').length).toBe(pdfPageCount(buffer));
    });

    it('keeps "Cost of the day" on the same page as the last row of its table, however full the page is', async () => {
      // Each count moves the end of the table a little further down the page, so some of them end it right at the
      // bottom, where the cost line alone would fall onto the next page.
      let pageBreaks = 0;
      for (let count = 14; count <= 40; count += 1) {
        const buffer = await renderPdf(
          data({
            days: [
              {
                dayNumber: 1,
                date: '2026-12-20',
                cityName: 'Cairo',
                notes: '',
                activities: Array.from({ length: count }, (_, j) => ({
                  name: `Stop ${j + 1}`, description: '', time: '10:00', cost: '1.00 USD',
                })),
                otherCosts: [],
                costs: [`${count}.00 USD`],
              },
            ],
          }),
        );
        if (pdfPageCount(buffer) > 1) pageBreaks += 1;
        const pages = pdfStreamTexts(buffer).map((text) => text.split('\n'));
        const withCost = pages.filter((lines) => lines.some((line) => line.startsWith('Cost of the day: ')));
        expect(withCost).toHaveLength(1);
        expect(withCost[0]).toContain(`Stop ${count}`);
      }
      expect(pageBreaks).toBeGreaterThan(0);
    });

    it('renders the dark theme: the dark background on every page of a long itinerary, the same text', async () => {
      const long = data({
        days: Array.from({ length: 12 }, (_, i) => ({
          dayNumber: i + 1,
          date: '2026-12-20',
          cityName: 'Cairo',
          notes: 'Notes for the day',
          activities: [{ name: `Activity ${i + 1}`, description: 'Details', time: '09:00', cost: '10.00 USD' }],
          otherCosts: [],
          costs: ['10.00 USD'],
        })),
      });
      const dark = await renderPdf(long, 'dark');
      const pages = pdfPageCount(dark);
      expect(pages).toBeGreaterThan(1);
      expect(pdfPageFills(dark)).toEqual(Array.from({ length: pages }, () => '#171614'));
      expect(pdfPageFills(await renderPdf(long))).toEqual([]);
      expect(pdfText(dark)).toEqual(pdfText(await renderPdf(long, 'light')));
    });

    it('says so when there are no days and no costs yet, and leaves out the author line', async () => {
      const text = pdfText(
        await renderPdf(
          toPdfData({ ...meta, authorName: null, days: [], summary: summary([]), cityNames: new Map(), now: NOW }),
        ),
      );
      expect(text).toContain('From 20 Dec 2026  ·  0 days');
      expect(text).toContain('No days have been planned yet.');
      expect(text).toContain('No costs have been planned yet.');
      expect(text).not.toContain('By ');
    });

    it('draws Arabic, mixed lines and characters the font lacks without failing, as a valid PDF', async () => {
      const buffer = await renderPdf(
        data({
          title: 'رحلة إلى مصر',
          authorName: 'أحمد',
          days: [
            {
              dayNumber: 1,
              date: '2026-12-20',
              cityName: 'Cairo',
              notes: 'ملاحظات عن اليوم الأول: الوصول والراحة في الفندق ثم العشاء. '.repeat(6),
              costs: [],
              otherCosts: [],
              activities: [
                { name: 'زيارة الأهرامات', description: 'جولة صباحية مع مرشد', time: '09:30', cost: '60.00 USD' },
                { name: 'Beach 🏖 day 東京 서울', description: '', time: '14:00', cost: null },
              ],
            },
          ],
        }),
      );
      expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
      expect(buffer.toString('latin1').trimEnd().endsWith('%%EOF')).toBe(true);
      const text = pdfText(buffer);
      expect(text).toContain('Sun, 20 Dec 2026'); // the Latin parts are still there
      expect(text).toContain('Beach ? day ?? ??'); // no glyph in the font for the emoji, Chinese or Korean: one ? each
      expect(text).not.toContain('\u200e'); // direction marks are never drawn
    });

    it('turns control characters in user text into spaces', async () => {
      const text = pdfText(await renderPdf(data({ title: 'Cairo\u0007trip ✈ Café' })));
      expect(text).toContain('Cairo trip ✈ Café');
    });
  });

  describe('pdfFilename', () => {
    it('is a safe .pdf name made from the title', () => {
      expect(pdfFilename('Two weeks in Egypt & the UAE!')).toBe(
        'itinerary-two-weeks-in-egypt-the-uae.pdf',
      );
      expect(pdfFilename('رحلة')).toBe('itinerary.pdf');
      expect(pdfFilename('x'.repeat(200)).length).toBeLessThanOrEqual(60);
    });
  });
});
