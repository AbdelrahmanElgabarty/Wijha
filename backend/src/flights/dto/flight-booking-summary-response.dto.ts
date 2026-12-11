import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  BookingStatus,
  BookingType,
  CabinClass,
  RefundStatus,
} from '../../common';
import {
  BookingPassengerResponseDto,
  FlightBookingSegmentResponseDto,
  PassengerCountsDto,
} from './flight-booking-response.dto';
import { FlightResponseDto } from './flight-response.dto';
import { SeatSelectionDto } from './select-seat.dto';

export class FlightBookingSummarySegmentDto extends FlightBookingSegmentResponseDto {
  @ApiProperty({ type: FlightResponseDto })
  flight: FlightResponseDto;
}

/** The latest refund as published by PAY-03's `RefundSummary`; Stripe ids and the user id stay internal. */
export class FlightBookingRefundDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d05' })
  id: string;

  @ApiProperty({ enum: BookingType, example: BookingType.FLIGHT })
  bookingType: BookingType;

  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0f' })
  bookingId: string;

  @ApiProperty({ enum: RefundStatus, example: RefundStatus.REFUNDED })
  status: RefundStatus;

  @ApiProperty({ example: 12500, description: 'Integer minor units (cents)' })
  amountCents: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiPropertyOptional({ example: 'Cancelled per tier 2' })
  reason?: string;

  @ApiProperty({ example: '2026-11-18T10:00:00.000Z' })
  createdAt: Date;
}

/** FLT-27: a flight change waiting for its fare-difference payment (or its refund to be sent). */
export class FlightPendingChangeDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0e', description: 'The replacement flight.' })
  replacementFlightId: string;

  @ApiProperty({ example: 4500, description: 'Positive: still to pay; negative: to be refunded. Integer cents.' })
  differenceCents: number;

  @ApiProperty({ example: 49500, description: 'The booking total once the change is applied.' })
  newTotalCents: number;

  @ApiProperty({
    example: '2026-11-18T10:10:00.000Z',
    description: 'The replacement seats are held until then; after it the change is released and nothing is charged.',
  })
  expiresAt: string;
}

/** FLT-27: one fare difference paid or refunded by a flight change. */
export class FlightFareChangeDto {
  @ApiProperty({ enum: ['PAYMENT', 'REFUND'], example: 'PAYMENT' })
  kind: 'PAYMENT' | 'REFUND';

  @ApiProperty({ example: 4500, description: 'Integer cents, always positive.' })
  amountCents: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiPropertyOptional({
    enum: RefundStatus,
    example: RefundStatus.REFUNDED,
    description: 'Refunds only: where the refund is.',
  })
  refundStatus?: RefundStatus;

  @ApiProperty({ example: '2026-11-18T10:00:00.000Z' })
  createdAt: string;
}

export class FlightBookingSummaryResponseDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0f' })
  id: string;

  @ApiProperty({ type: FlightResponseDto })
  flight: FlightResponseDto;

  @ApiProperty({
    type: [FlightBookingSummarySegmentDto],
    description: 'Outbound then return; a one-way booking has one segment',
  })
  segments: FlightBookingSummarySegmentDto[];

  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY })
  cabinClass: CabinClass;

  @ApiProperty({ type: PassengerCountsDto })
  passengerCounts: PassengerCountsDto;

  @ApiProperty({
    type: [BookingPassengerResponseDto],
    description:
      'Passenger names, dates of birth, types and baggage; empty for legacy bookings created before FLT-19',
  })
  passengers: BookingPassengerResponseDto[];

  @ApiProperty({
    example: 3000,
    description: 'Total extra-baggage fees in integer cents',
  })
  baggageFeeCents: number;

  @ApiProperty({
    example: 139500,
    description: 'Payable booking amount in integer cents',
  })
  totalCents: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.PENDING_PAYMENT })
  status: BookingStatus;

  @ApiProperty({
    example: '2026-11-07T12:10:00.000Z',
    nullable: true,
    description:
      'UTC hold expiry time while the booking waits for payment; null once it is confirmed',
  })
  holdExpiresAt: string | null;

  @ApiPropertyOptional({
    example: 'FLT-9F2C41A7B3D84E60',
    description:
      'Unique booking reference, present once the booking is confirmed. Absent while pending payment and for historical confirmed bookings created before FLT-23.',
  })
  bookingReference?: string;

  @ApiPropertyOptional({
    type: [SeatSelectionDto],
    description:
      'Seats the traveler chose (FLT-28), at most one per passenger per flight. Absent until a seat is chosen.',
  })
  seatSelections?: SeatSelectionDto[];

  @ApiPropertyOptional({
    type: FlightBookingRefundDto,
    nullable: true,
    description:
      'Latest refund for this booking, read through RefundsService.getLatestForBooking; null when no refund was issued. Present on every booking that is no longer pending payment.',
  })
  refund?: FlightBookingRefundDto | null;

  @ApiPropertyOptional({
    type: FlightPendingChangeDto,
    description: 'FLT-27: present while a flight change with a different fare is waiting for its payment or refund.',
  })
  pendingChange?: FlightPendingChangeDto;

  @ApiPropertyOptional({
    type: [FlightFareChangeDto],
    description:
      'FLT-27: fare differences paid or refunded by flight changes, oldest first. Absent when there are none. The cancellation refund is `refund`, never listed here.',
  })
  fareChanges?: FlightFareChangeDto[];
}
