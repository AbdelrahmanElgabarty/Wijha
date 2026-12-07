import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsMongoId, Min } from 'class-validator';
import {
  ItinerarySavedItemLean,
  SavedItemKind,
} from '../schemas/itinerary-saved-item.schema';
import { ItineraryIdParamDto } from './itinerary-id-param.dto';

/** The most hotels, and the most flights, one itinerary can keep saved. */
export const SAVED_ITEMS_MAX = 50;

/** Body of POST /api/itineraries/:id/saved-hotels (ITN-25). */
export class SaveHotelDto {
  @ApiProperty({
    example: '6730a1f2c3d4e5f607182950',
    description: 'The hotel to save.',
  })
  @IsMongoId({ message: 'hotelId must be a valid id' })
  hotelId: string;

  @ApiProperty({
    example: 1,
    description:
      'The day where the city stay starts (the same `fromDayNumber` as GET /api/itineraries/:id/hotels). The stay dates are taken from the itinerary.',
  })
  @Type(() => Number)
  @IsInt({ message: 'fromDayNumber must be a whole number' })
  @Min(1, { message: 'fromDayNumber must be at least 1' })
  fromDayNumber: number;
}

/** Body of POST /api/itineraries/:id/saved-flights (ITN-26). */
export class SaveFlightDto {
  @ApiProperty({
    example: '6730a1f2c3d4e5f607182951',
    description: 'The flight to save.',
  })
  @IsMongoId({ message: 'flightId must be a valid id' })
  flightId: string;
}

export class SavedItemParamDto extends ItineraryIdParamDto {
  @ApiProperty({
    example: '674a1b2c3d4e5f6a7b8c9d60',
    description: 'The `id` of the saved item (not the hotel or flight id).',
  })
  @IsMongoId({ message: 'savedId must be a valid id' })
  savedId: string;
}

export class SavedItemDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d60' })
  id: string;

  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0e' })
  itineraryId: string;

  @ApiProperty({ enum: SavedItemKind, example: SavedItemKind.HOTEL })
  kind: SavedItemKind;

  @ApiProperty({
    example: '6730a1f2c3d4e5f607182950',
    description: 'The hotel id or the flight id.',
  })
  refId: string;

  @ApiProperty({
    example: 'Nile Palace',
    description: 'The hotel name, or the flight number with its airports.',
  })
  name: string;

  @ApiProperty({
    example: '2027-03-01',
    type: String,
    nullable: true,
    description: 'Hotels: check-in of the saved stay. null for a flight.',
  })
  checkIn: string | null;

  @ApiProperty({
    example: '2027-03-04',
    type: String,
    nullable: true,
    description: 'Hotels: check-out of the saved stay. null for a flight.',
  })
  checkOut: string | null;

  @ApiProperty({
    example: '2027-03-01T08:30:00.000Z',
    type: String,
    nullable: true,
    description: 'Flights: departure time (UTC). null for a hotel.',
  })
  departureAt: string | null;

  @ApiProperty({
    example: 'Europe/London',
    type: String,
    nullable: true,
    description:
      'Flights: IANA time zone of the departure airport, to show departureAt in local time. null for a hotel, and for a flight saved before this field existed.',
  })
  departureTimeZone: string | null;
}

/** Response DTO, never the raw document. */
export function toSavedItemDto(doc: ItinerarySavedItemLean): SavedItemDto {
  return {
    id: doc._id.toString(),
    itineraryId: doc.itineraryId.toString(),
    kind: doc.kind,
    refId: doc.refId.toString(),
    name: doc.name,
    checkIn: doc.checkIn ?? null,
    checkOut: doc.checkOut ?? null,
    departureAt: doc.departureAt ? doc.departureAt.toISOString() : null,
    departureTimeZone: doc.departureTimeZone ?? null,
  };
}
