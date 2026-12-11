import { ApiProperty } from '@nestjs/swagger';
import { FreeDateRangeDto } from './free-rooms-response.dto';

/** One hotel of a search result (HTL-11). */
export class HotelSearchItemDto {
  @ApiProperty({ example: '6730a1f2c3d4e5f607182930' })
  id: string;

  @ApiProperty({ example: 'Nile View Hotel' })
  name: string;

  @ApiProperty({ example: 'CAI' })
  cityId: string;

  @ApiProperty({ example: 'Cairo' })
  cityName: string;

  @ApiProperty({ example: 'EG' })
  countryCode: string;

  @ApiProperty({ example: 'Egypt' })
  countryName: string;

  @ApiProperty({ example: 4 })
  starRating: number;

  @ApiProperty({ example: 3, description: 'How many rooms of this hotel are free for the whole stay.' })
  freeRooms: number;

  @ApiProperty({
    example: true,
    description:
      'Always true in GET /hotels/search (HTL-11). False only in GET /hotels/search/partly-available: fewer rooms are free for the whole stay than the search asked for, so the page can say "only N rooms free"; cheapestTotalCents is then the cheapest single free room for the stay.',
  })
  enoughRooms: boolean;

  @ApiProperty({ example: 3 })
  nights: number;

  @ApiProperty({
    example: 48000,
    nullable: true,
    type: Number,
    description:
      'Cheapest total for the whole stay in integer cents: nights x the cheapest nightly sum of the requested number of free rooms that together fit the guests. When enoughRooms is false: nights x the cheapest single free room. A "from" price, not a booking. Null only when partlyFree is true: no room can be booked for the whole stay, so there is no stay price.',
  })
  cheapestTotalCents: number | null;

  @ApiProperty({
    example: false,
    description:
      'Always false in GET /hotels/search (HTL-11). True only in GET /hotels/search/partly-available (Q4): no room is free for the whole stay, but some are free for part of it; freeRooms is 0, enoughRooms false, cheapestTotalCents null.',
  })
  partlyFree: boolean;

  @ApiProperty({
    type: [FreeDateRangeDto],
    description:
      'When partlyFree is true: the free [startDate, endDate) range of each partly free room inside the searched stay (one per room, exact duplicates listed once), in date order. Ranges of different rooms may overlap; they are not joined. Empty otherwise.',
  })
  freeRanges: FreeDateRangeDto[];

  @ApiProperty({ example: 'EGP' })
  currency: string;
}

export class HotelSearchPageDto {
  @ApiProperty({ type: [HotelSearchItemDto] })
  items: HotelSearchItemDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 1 })
  total: number;

  @ApiProperty({ example: 1 })
  totalPages: number;

}
