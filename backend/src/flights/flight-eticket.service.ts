import { Injectable } from '@nestjs/common';
import { CabinClass, PassengerType, utcToLocal } from '../common';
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
  PDF_BRAND_NAME,
  pdfColors,
  PdfTheme,
} from '../pdf/pdf-design';
import {
  FlightBookingLean,
  getFlightBookingSegments,
} from './schemas/flight-booking.schema';
import { FlightLean } from './schemas/flight.schema';
import { arrivalDayMark, formatFlightDuration } from '../notifications/email-details';

/** What the traveler sees on the PDF: names/types only, never passport or identity numbers. */
export interface FlightETicketPassenger {
  fullName: string;
  passengerType: PassengerType;
}

export interface FlightETicketSegment {
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureLocal: string;
  arrivalLocal: string;
  cabinClass: CabinClass;
  seats: number;
  /** Final test: time in the air, `3 h 20 min`. */
  duration: string;
  /** Final test: `+1 day` when the arrival's local date is later than the departure's, else empty. */
  arrivalDayMark: string;
}

export interface FlightETicketData {
  bookingReference: string;
  bookingId: string;
  issuedAt: string;
  passengers: FlightETicketPassenger[];
  passengerCounts: { adults: number; children: number; infants: number };
  segments: FlightETicketSegment[];
}

/** FLT-23: the bytes and attachment name for one authorized e-ticket download. */
export interface FlightETicketFile {
  buffer: Buffer;
  filename: string;
  bookingReference: string;
}

/**
 * FLT-23: renders an authorized request's e-ticket in memory. The PDF is never written to the
 * uploads folder or any other public location, and it carries no payment or identity-document data.
 */
@Injectable()
export class FlightETicketService {
  /**
   * Pure shaping step, so round-trip tickets can be checked without parsing PDF bytes. `flights`
   * must be in the same outbound-then-return order as the booking's segments.
   */
  buildData(
    booking: FlightBookingLean,
    flights: FlightLean[],
    issuedAt: Date = new Date(),
  ): FlightETicketData {
    const segments = getFlightBookingSegments(booking).map((segment, index) => {
      const flight = flights[index];
      return {
        flightNumber: flight.flightNumber,
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
        departureLocal: utcToLocal(
          flight.departureAt,
          flight.departureTimeZone,
        ),
        arrivalLocal: utcToLocal(flight.arrivalAt, flight.arrivalTimeZone),
        cabinClass: segment.cabinClass,
        seats: segment.seats,
        duration: formatFlightDuration(flight.departureAt, flight.arrivalAt),
        arrivalDayMark: arrivalDayMark(flight),
      };
    });

    return {
      bookingReference: booking.bookingReference ?? '',
      bookingId: booking._id.toString(),
      issuedAt: issuedAt.toISOString(),
      passengers: (booking.passengers ?? []).map((passenger) => ({
        fullName: passenger.fullName,
        passengerType: passenger.passengerType,
      })),
      passengerCounts: {
        adults: booking.passengerCounts.adults,
        children: booking.passengerCounts.children,
        infants: booking.passengerCounts.infants,
      },
      segments,
    };
  }

  async render(data: FlightETicketData, theme: PdfTheme = 'light'): Promise<Buffer> {
    const { doc, finished } = createPdf(`E-ticket ${data.bookingReference}`, theme);
    try {
      this.write(doc, data);
      finishPdf(doc, `${PDF_BRAND_NAME}  ·  E-ticket ${data.bookingReference}`);
    } catch (error) {
      doc.emit('error', error);
    }
    return finished;
  }

  /** FLT-23 with the shared PDF design: header band, key facts, one card per flight, the passengers, the notice. */
  private write(doc: PDFKit.PDFDocument, data: FlightETicketData): void {
    const counts = data.passengerCounts;
    const travellers = [
      plural(counts.adults, 'adult'),
      plural(counts.children, 'child', 'children'),
      plural(counts.infants, 'infant'),
    ].filter((part) => part !== '');

    drawHeaderBand(doc, {
      kicker: 'E-TICKET',
      title: `Booking ${data.bookingReference}`,
      subtitles: [`Electronic flight ticket  ·  Issued ${formatIssued(data.issuedAt)}`],
    });

    drawFacts(doc, [
      { label: 'Booking reference', value: data.bookingReference },
      { label: 'Trip', value: data.segments.length === 2 ? 'Round trip' : data.segments.length === 1 ? 'One way' : `${data.segments.length} flights` },
      { label: 'Travellers', value: travellers.join(', ') || '–' },
    ]);

    drawSectionHeading(doc, 'Flights', 110);
    data.segments.forEach((segment, index) => {
      const leg = data.segments.length === 2 ? (index === 0 ? 'Outbound' : 'Return') : `Flight ${index + 1}`;
      this.drawSegment(doc, segment, leg);
    });

    drawSectionHeading(doc, 'Passengers');
    if (data.passengers.length > 0) {
      drawTable(
        doc,
        [
          { header: '#', weight: 0.5 },
          { header: 'Name', weight: 5 },
          { header: 'Type', weight: 1.6 },
        ],
        data.passengers.map((passenger, index) => ({
          cells: [String(index + 1), passenger.fullName, titleCase(passenger.passengerType)],
        })),
      );
    } else {
      drawParagraph(
        doc,
        `Adults: ${counts.adults}  ·  Children: ${counts.children}  ·  Infants: ${counts.infants}`,
        { size: 10.5 },
      );
    }
    drawParagraph(doc, `Booking ID: ${data.bookingId}`, { size: 8.5, color: pdfColors(doc).muted }, 14);

    drawSectionHeading(doc, 'Before you fly', 30);
    drawParagraph(
      doc,
      'Present this e-ticket with a valid identity document at check-in. ' +
        'This ticket stores no identity-document number and no payment data.',
      { size: 10, color: pdfColors(doc).muted },
    );
  }

  /** One flight as a shaded card: leg and flight number, the route in large letters, departure and arrival, cabin. */
  private drawSegment(doc: PDFKit.PDFDocument, segment: FlightETicketSegment, leg: string): void {
    const left = contentLeft();
    const width = contentWidth(doc);
    const pad = 14;
    const inner = width - pad * 2;
    const half = (inner - 16) / 2;
    const labelStyle = { font: FONT_BOLD, size: 8, color: pdfColors(doc).muted };
    const routeStyle = { font: FONT_BOLD, size: 20, color: pdfColors(doc).accentText };
    const timeLabel = { font: FONT_BOLD, size: 7.5, color: pdfColors(doc).muted };
    const timeStyle = { font: FONT_REGULAR, size: 10.5, color: pdfColors(doc).text };
    const cabinStyle = { font: FONT_REGULAR, size: 9.5, color: pdfColors(doc).muted };
    const height = 114;

    ensureSpace(doc, height + 12);
    const top = doc.y;
    doc.save().roundedRect(left, top, width, height, 6).fill(pdfColors(doc).shade).restore();
    doc.save().rect(left, top, 4, height).fill(pdfColors(doc).primary).restore();

    let y = top + pad;
    drawText(doc, `${leg.toUpperCase()}  ·  ${segment.flightNumber}`, labelStyle, { x: left + pad, y, width: inner });
    y += 16;
    drawText(doc, `${segment.departureAirport}  →  ${segment.arrivalAirport}`, routeStyle, { x: left + pad, y, width: inner });
    y += 34;
    drawText(doc, 'DEPARTS (LOCAL TIME)', timeLabel, { x: left + pad, y, width: half });
    // Final test: "+1 DAY" on the label, so a next-day arrival is never read as the same day.
    const arrivesLabel = `ARRIVES (LOCAL TIME)${segment.arrivalDayMark ? `  ·  ${segment.arrivalDayMark.toUpperCase()}` : ''}`;
    drawText(doc, arrivesLabel, timeLabel, { x: left + pad + half + 16, y, width: half });
    y += 12;
    drawText(doc, formatLocal(segment.departureLocal), timeStyle, { x: left + pad, y, width: half });
    drawText(doc, formatLocal(segment.arrivalLocal), timeStyle, { x: left + pad + half + 16, y, width: half });
    y += 22;
    const flightTime = segment.duration ? `  ·  Flight time: ${segment.duration}` : '';
    drawText(doc, `Cabin: ${titleCase(segment.cabinClass)}  ·  Seats: ${segment.seats}${flightTime}`, cabinStyle, {
      x: left + pad,
      y,
      width: inner,
    });
    doc.x = left;
    doc.y = top + height + 12;
  }
}

function plural(count: number, one: string, many = `${one}s`): string {
  return count === 0 ? '' : `${count} ${count === 1 ? one : many}`;
}

/** PREMIUM_ECONOMY as "Premium economy". */
function titleCase(value: string): string {
  const words = value.toLowerCase().split('_');
  return [words[0].charAt(0).toUpperCase() + words[0].slice(1), ...words.slice(1)].join(' ');
}

/** "2026-12-14T10:30:00+02:00" (utcToLocal) as "Mon 14 Dec 2026, 10:30 (UTC+02:00)". */
export function formatLocal(local: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}([+-]\d{2}:\d{2})$/.exec(local);
  return match ? `${formatDayDate(match[1])}, ${match[2]} (UTC${match[3]})` : local;
}

/** An ISO instant as "14 Dec 2026, 09:05 UTC". */
function formatIssued(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  return match ? `${formatShortDate(match[1])}, ${match[2]} UTC` : iso;
}
