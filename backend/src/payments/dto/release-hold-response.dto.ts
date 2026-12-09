import { ApiProperty } from '@nestjs/swagger';
import { BookingStatus, BookingType } from '../../common';

/** POST /api/bookings/:type/:id/release-hold response (row 17: Cancel on the checkout page). */
export class ReleaseHoldResponseDto {
  @ApiProperty({ enum: BookingType, example: BookingType.FLIGHT })
  bookingType: BookingType;

  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d01' })
  bookingId: string;

  @ApiProperty({
    enum: [BookingStatus.EXPIRED],
    example: BookingStatus.EXPIRED,
    description: 'Always EXPIRED: the hold was released and the seats or room are free again. Nothing was charged.',
  })
  status: BookingStatus;
}
