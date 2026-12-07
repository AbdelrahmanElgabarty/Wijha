import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AuthenticatedUser,
  paginate,
  PaginatedResponse,
  PaginationDto,
} from '../common';
import { Flight } from '../flights/schemas/flight.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { groupDaysByCity } from './dto/city-group.dto';
import { addDays, toItineraryDay } from './dto/itinerary-day.dto';
import {
  SAVED_ITEMS_MAX,
  SaveFlightDto,
  SaveHotelDto,
  SavedItemDto,
  toSavedItemDto,
} from './dto/saved-items.dto';
import { Itinerary, ItineraryLean } from './schemas/itinerary.schema';
import {
  ItinerarySavedItem,
  ItinerarySavedItemLean,
  SavedItemKind,
} from './schemas/itinerary-saved-item.schema';

/**
 * ITN-25 and ITN-26: the owner saves a hotel (for one city stay) or a flight to their itinerary, lists what they saved,
 * and removes it again. Saved items are a shortlist: they never count in the budget.
 */
@Injectable()
export class ItinerarySavedItemsService {
  constructor(
    @InjectModel(ItinerarySavedItem.name)
    private readonly model: Model<ItinerarySavedItem>,
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Flight.name) private readonly flights: Model<Flight>,
  ) {}

  /**
   * Saves a hotel for the city stay that starts on `fromDayNumber`. The stay (check-in = the group's first day,
   * check-out = the day after its last day, as in ITN-25) is worked out from the itinerary, never sent. The hotel must
   * be an active hotel in the city of that stay. Someone else's or an unknown itinerary is a 404; saving the same hotel
   * for the same stay again is a 409.
   */
  async saveHotel(
    user: AuthenticatedUser,
    itineraryId: string,
    dto: SaveHotelDto,
  ): Promise<SavedItemDto> {
    const itinerary = await this.ownItinerary(user, itineraryId);
    const groups = groupDaysByCity(
      (itinerary.days ?? []).map((day, index) =>
        toItineraryDay(day, index, itinerary.startDate),
      ),
    );
    const group = groups.find((one) => one.fromDayNumber === dto.fromDayNumber);
    if (!group) {
      throw this.badField(
        'fromDayNumber',
        groups.length === 0
          ? 'the itinerary has no days yet'
          : `no city group starts on day ${dto.fromDayNumber}; groups start on days ${groups
              .map((one) => one.fromDayNumber)
              .join(', ')}`,
      );
    }
    const hotel = await this.hotels
      .findOne({ _id: dto.hotelId, isActive: true })
      .select('name cityId')
      .lean<{ _id: Types.ObjectId; name: string; cityId: string }>()
      .exec();
    if (!hotel) throw new NotFoundException('Hotel not found');
    if (hotel.cityId !== group.cityId) {
      throw this.badField(
        'hotelId',
        'this hotel is not in the city of that stay',
      );
    }
    return this.create(user, itinerary._id, {
      kind: SavedItemKind.HOTEL,
      refId: hotel._id,
      name: hotel.name,
      checkIn: group.startDate,
      checkOut: addDays(group.endDate, 1),
    });
  }

  /** Saves a flight. The flight must exist; saving it twice is a 409. */
  async saveFlight(
    user: AuthenticatedUser,
    itineraryId: string,
    dto: SaveFlightDto,
  ): Promise<SavedItemDto> {
    const itinerary = await this.ownItinerary(user, itineraryId);
    const flight = await this.flights
      .findById(dto.flightId)
      .select(
        'flightNumber departureAirport arrivalAirport departureAt departureTimeZone',
      )
      .lean<{
        _id: Types.ObjectId;
        flightNumber: string;
        departureAirport: string;
        arrivalAirport: string;
        departureAt: Date;
        departureTimeZone: string;
      }>()
      .exec();
    if (!flight) throw new NotFoundException('Flight not found');
    return this.create(user, itinerary._id, {
      kind: SavedItemKind.FLIGHT,
      refId: flight._id,
      name: `${flight.flightNumber} ${flight.departureAirport} to ${flight.arrivalAirport}`,
      departureAt: flight.departureAt,
      departureTimeZone: flight.departureTimeZone,
    });
  }

  /** What the owner saved of one kind, oldest first, one page at a time (GEN-05). */
  async list(
    user: AuthenticatedUser,
    itineraryId: string,
    kind: SavedItemKind,
    query: PaginationDto,
  ): Promise<PaginatedResponse<SavedItemDto>> {
    await this.ownItinerary(user, itineraryId);
    return paginate(
      this.model,
      {
        itineraryId: new Types.ObjectId(itineraryId),
        ownerId: new Types.ObjectId(user.userId),
        kind,
      },
      query,
      {
        sort: { _id: 1 },
        map: (doc: ItinerarySavedItemLean) => toSavedItemDto(doc),
      },
    );
  }

  /**
   * Removes one saved item: ONE delete whose filter holds its id, the itinerary, the owner and the kind, so someone
   * else's, an unknown, an already removed one, one of another itinerary, or one of the other kind all answer 404.
   */
  async remove(
    user: AuthenticatedUser,
    itineraryId: string,
    savedId: string,
    kind: SavedItemKind,
  ): Promise<void> {
    const result = await this.model
      .deleteOne({
        _id: savedId,
        itineraryId: new Types.ObjectId(itineraryId),
        ownerId: new Types.ObjectId(user.userId),
        kind,
      })
      .exec();
    if (result.deletedCount === 0) {
      throw new NotFoundException('Saved item not found');
    }
  }

  /** Called when an itinerary is deleted: its saved items go with it. */
  async removeForItinerary(itineraryId: Types.ObjectId): Promise<void> {
    await this.model.deleteMany({ itineraryId }).exec();
  }

  private async ownItinerary(
    user: AuthenticatedUser,
    itineraryId: string,
  ): Promise<ItineraryLean> {
    const itinerary = await this.itineraries
      .findOne({ _id: itineraryId, authorId: new Types.ObjectId(user.userId) })
      .lean<ItineraryLean>()
      .exec();
    if (!itinerary) throw new NotFoundException('Itinerary not found');
    return itinerary;
  }

  private async create(
    user: AuthenticatedUser,
    itineraryId: Types.ObjectId,
    fields: Pick<
      ItinerarySavedItem,
      | 'kind'
      | 'refId'
      | 'name'
      | 'checkIn'
      | 'checkOut'
      | 'departureAt'
      | 'departureTimeZone'
    >,
  ): Promise<SavedItemDto> {
    const ownerId = new Types.ObjectId(user.userId);
    const full = () =>
      new ConflictException(
        `An itinerary keeps at most ${SAVED_ITEMS_MAX} saved ${fields.kind === SavedItemKind.HOTEL ? 'hotels' : 'flights'}; remove one first`,
      );
    const count = () =>
      this.model.countDocuments({ itineraryId, kind: fields.kind });
    if ((await count()) >= SAVED_ITEMS_MAX) throw full();
    let created;
    try {
      created = await this.model.create({ itineraryId, ownerId, ...fields });
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        throw new ConflictException(
          fields.kind === SavedItemKind.HOTEL
            ? 'This hotel is already saved for this stay'
            : 'This flight is already saved',
        );
      }
      throw error;
    }
    // Two saves at the same moment can both pass the check above. Count again now that this row exists: if the cap
    // is passed, take this row back out. Both racing requests may then be refused, but the list never exceeds the cap.
    if ((await count()) > SAVED_ITEMS_MAX) {
      await this.model.deleteOne({ _id: created._id }).exec();
      throw full();
    }
    return toSavedItemDto(created.toObject<ItinerarySavedItemLean>());
  }

  private badField(field: string, message: string): BadRequestException {
    return new BadRequestException({
      message: 'Validation failed',
      details: [{ field, message }],
    });
  }
}
