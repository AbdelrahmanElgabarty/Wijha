import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsMongoId, IsOptional } from 'class-validator';
import { FlightBookingRefundDto, FlightBookingSummaryResponseDto } from './flight-booking-summary-response.dto';

/**
 * Body of `PATCH /api/flight-bookings/:id/change-flight` (FLT-27). The cabin, route and airline are
 * not client inputs: the replacement must keep the booking's existing cabin and route, and the
 * lead-approved slice only allows another flight of the same airline.
 *
 * Called twice when the fare differs:
 * 1. `{ flightId, confirm: false }` previews the new total and the difference and changes nothing.
 * 2. `{ flightId, confirm: true, expectedDifferenceCents }` makes the change. The difference is
 *    required when it is not 0, so a fare that changed in between can never be charged or refunded
 *    without the traveler seeing it.
 */
export class ChangeFlightBookingDto {
  @ApiProperty({
    example: '674a1b2c3d4e5f6a7b8c9d0e',
    description:
      'The replacement flight. It must be a different SCHEDULED flight on the booking outbound route, in the same cabin and on the same airline.',
  })
  @IsMongoId()
  flightId: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description:
      'false previews the change without changing anything. true (the default, so an equal-fare change keeps working with only flightId) makes the change.',
  })
  @IsOptional()
  @IsBoolean({ message: 'confirm must be true or false' })
  confirm?: boolean;

  @ApiPropertyOptional({
    example: 4500,
    description:
      'Required when confirm is true and the fare differs: the exact differenceCents of the preview (positive to pay, negative to be refunded). A different current difference answers 409 and changes nothing.',
  })
  @IsOptional()
  @IsInt({ message: 'expectedDifferenceCents must be a whole number of cents' })
  expectedDifferenceCents?: number;
}

/** FLT-27: what the traveler still has to do (if anything) to finish a flight change. */
export class FlightChangePaymentDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d03' })
  paymentId: string;

  @ApiProperty({ example: 'pi_3Q.._secret_abc', description: 'Pass to Stripe.js to confirm the PaymentIntent for the difference.' })
  clientSecret: string;

  @ApiProperty({ example: 4500, description: 'The fare difference to pay, integer cents.' })
  amountCents: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiProperty({
    example: '2026-11-18T10:10:00.000Z',
    description: 'Pay before this; afterwards the replacement seats are released and the booking stays on its flight.',
  })
  expiresAt: string;
}

export type FlightChangeOutcome = 'PREVIEW' | 'CHANGED' | 'PAYMENT_REQUIRED';

export class FlightChangeResponseDto {
  @ApiProperty({
    enum: ['PREVIEW', 'CHANGED', 'PAYMENT_REQUIRED'],
    example: 'PAYMENT_REQUIRED',
    description:
      'PREVIEW: nothing changed. CHANGED: the booking is on the replacement flight (any lower-fare refund is sent). PAYMENT_REQUIRED: the replacement seats are held; pay the difference with `payment` and the booking moves once Stripe confirms it.',
  })
  outcome: FlightChangeOutcome;

  @ApiProperty({ example: 45000 })
  currentTotalCents: number;

  @ApiProperty({ example: 49500 })
  newTotalCents: number;

  @ApiProperty({ example: 4500, description: 'newTotalCents - currentTotalCents: positive to pay, negative to be refunded, 0 for the same fare.' })
  differenceCents: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiProperty({ type: FlightBookingSummaryResponseDto, description: 'The booking as it is after this call.' })
  booking: FlightBookingSummaryResponseDto;

  @ApiPropertyOptional({ type: FlightChangePaymentDto, description: 'PAYMENT_REQUIRED only.' })
  payment?: FlightChangePaymentDto;

  @ApiPropertyOptional({ type: FlightBookingRefundDto, description: 'CHANGED to a lower fare only: the refund of the difference.' })
  refund?: FlightBookingRefundDto;
}
