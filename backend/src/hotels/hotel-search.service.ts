import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PLATFORM_CURRENCY, toPaginated } from '../common';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { HotelSearchQueryDto, HotelSortBy, HotelSortOrder } from './dto/hotel-search-query.dto';
import { HotelSearchItemDto, HotelSearchPageDto } from './dto/hotel-search-response.dto';
import { FreeRoom, HotelAvailabilityService, PartlyFreeRoom } from './hotel-availability.service';
import { cheapestNightlyCombination, distinctRanges, nightsBetween, todayUtc } from './hotel-availability.rules';
import { Hotel } from './schemas/hotel.schema';

interface FieldError {
  field: string;
  message: string;
}

/** A hotel that passed the availability check, with the values the HTL-12 filters and sorts need. */
interface SearchMatch {
  item: HotelSearchItemDto;
  /** Cheapest price per night of the requested rooms, in integer cents. */
  nightly: number;
  /** Average review rating, or null when the hotel has no visible review yet. */
  rating: number | null;
  /** False when the hotel has fewer free rooms than requested: such a hotel is never in the main list (HTL-11). */
  enoughRooms: boolean;
  /** Q4: no room free for the whole stay, only for part of it. Never in the main list (HTL-11). */
  partlyFree: boolean;
}

/**
 * HTL-11: guest or user searches ACTIVE hotels by city OR country, dates, guests and rooms.
 *
 * Matching: `cityId` is a seeded city_id, `countryCode` a seeded country code (hotels store both). Exactly one of
 * them is required (none or both = 400); an id that is not seeded is a 400 too, not an empty list, so a typo is visible.
 *
 * A hotel is returned if it is ACTIVE and at least `rooms` of its rooms are free for every night
 * (HotelAvailabilityService) AND some choice of exactly `rooms` of those rooms has a combined maxOccupancy >= guests.
 * That is a feasibility check, not a booking: nothing is held or reserved, and the booking (HTL-16) re-checks.
 *
 * The main list (GET /hotels/search) is exactly that, as the workbook says: nothing in it is short of rooms or only
 * partly free, so its items, total and pages hold only hotels that fit the whole request.
 *
 * "Partly available for your dates" (an addition beyond the workbook, agreed by the team) is a SEPARATE list with its
 * own endpoint and pager (GET /hotels/search/partly-available, same query), never mixed into the main list:
 * - fewer free rooms than asked: at least one, but fewer than `rooms`, rooms free for the whole stay, with
 *   `enoughRooms: false` and the price of its cheapest single free room, so the traveller sees "only N rooms free";
 * - partly free (Q4): no room free for the whole stay but at least one free for some nights, see below.
 * Fewer-rooms hotels come first, then partly free ones, each in the chosen sort. A hotel with enough rooms that still
 * cannot fit the guests is in neither list.
 *
 * HTL-12: the matches can be narrowed by an inclusive price range per night (the cheapest qualifying room or
 * combination, the same figure the price sort uses) and by a minimum average review rating; a hotel without a rating
 * is excluded as soon as `minRating` is set. `sort=price|rating` plus `order=asc|desc` order the matches; unrated
 * hotels come last in both rating directions. Without new parameters the old HTL-11 order (cheapest first, then name,
 * then id) is unchanged, because the price sort is the default.
 *
 * Partly free hotels (Q4, partly available list only): a hotel with no room free for the whole stay but at least one
 * room free for some nights comes after the fewer-rooms hotels, with
 * `partlyFree: true`, each room's own free range, without duplicates (`freeRanges`) and no stay price (`cheapestTotalCents: null`).
 * The price filters use its cheapest partly free room per night; the rating filter applies as usual; the guest count is
 * not checked (nothing can be booked for these dates anyway, the hotel page explains the free dates).
 *
 * Bounded queries (independent of the number of hotels / rooms): hotels (1), city/country names (2), rooms (1),
 * reservations (1), and for the partly available list, only when some hotel has no free room: rooms (1) and reservations (1). Paging is done in memory on the matches, like flight search, because the match needs the
 * availability result.
 */
@Injectable()
export class HotelSearchService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    private readonly availability: HotelAvailabilityService,
    private readonly referenceData: ReferenceDataService,
  ) {}

  /** HTL-11: the main list, only hotels that fit the whole request. */
  async search(query: HotelSearchQueryDto, now: Date = new Date()): Promise<HotelSearchPageDto> {
    const { matches } = await this.collect(query, now, false);
    return this.page(matches, query);
  }

  /** The separate "partly available" list: fewer free rooms than asked, then partly free hotels (Q4). */
  async searchPartlyAvailable(query: HotelSearchQueryDto, now: Date = new Date()): Promise<HotelSearchPageDto> {
    const { partial } = await this.collect(query, now, true);
    return this.page(partial, query);
  }

  private page(matches: SearchMatch[], query: HotelSearchQueryDto): HotelSearchPageDto {
    const { page, limit } = query;
    return toPaginated(matches.slice((page - 1) * limit, page * limit).map((match) => match.item), matches.length, page, limit);
  }

  private async collect(
    query: HotelSearchQueryDto,
    now: Date,
    withPartial: boolean,
  ): Promise<{ matches: SearchMatch[]; partial: SearchMatch[] }> {
    const { checkIn, checkOut, guests, minPrice, maxPrice, minRating } = query;
    const rooms = query.rooms ?? 1;
    const sort = query.sort ?? HotelSortBy.PRICE;
    const order = query.order ?? HotelSortOrder.ASC;
    this.assertRules(query, now);

    const place = await this.resolvePlace(query);
    const hotels = await this.hotels
      .find({ isActive: true, ...place.filter })
      .select('name cityId countryCode starRating averageRating')
      .lean()
      .exec();

    const free = await this.availability.findFreeRooms(
      hotels.map((h) => h._id.toString()),
      checkIn,
      checkOut,
    );
    const freeByHotel = new Map<string, FreeRoom[]>();
    for (const room of free) freeByHotel.set(room.hotelId, [...(freeByHotel.get(room.hotelId) ?? []), room]);

    const nights = nightsBetween(checkIn, checkOut);
    const matches: SearchMatch[] = [];
    // HTL-11: never part of the main list; the partly available list has its own endpoint.
    const partial: SearchMatch[] = [];
    for (const hotel of hotels) {
      const freeRooms = freeByHotel.get(hotel._id.toString()) ?? [];
      const enoughRooms = freeRooms.length >= rooms;
      if (!enoughRooms && !withPartial) continue;
      const nightly = enoughRooms
        ? cheapestNightlyCombination(freeRooms, rooms, guests)
        : cheapestNightlyCombination(freeRooms, 1, 0);
      if (nightly === null) continue;
      if (minPrice !== undefined && nightly < minPrice) continue;
      if (maxPrice !== undefined && nightly > maxPrice) continue;
      const rating = hotel.averageRating ?? null;
      if (minRating !== undefined && (rating === null || rating < minRating)) continue;
      (enoughRooms ? matches : partial).push({
        nightly,
        rating,
        enoughRooms,
        partlyFree: false,
        item: {
          ...this.baseItem(hotel, place),
          freeRooms: freeRooms.length,
          enoughRooms,
          nights,
          cheapestTotalCents: nightly * nights,
          currency: PLATFORM_CURRENCY,
          partlyFree: false,
          freeRanges: [],
        },
      });
    }
    if (withPartial) {
      // Only hotels with no room free for the whole stay: one with free rooms is bookable (or hidden by a filter).
      const unlisted = hotels.filter((hotel) => !freeByHotel.has(hotel._id.toString()));
      const partly = unlisted.length
        ? await this.availability.findPartlyFreeRoomsOfHotels(
            unlisted.map((hotel) => hotel._id.toString()),
            checkIn,
            checkOut,
          )
        : [];
      const partlyByHotel = new Map<string, PartlyFreeRoom[]>();
      for (const room of partly) partlyByHotel.set(room.hotelId, [...(partlyByHotel.get(room.hotelId) ?? []), room]);
      for (const hotel of unlisted) {
        const rooms = partlyByHotel.get(hotel._id.toString());
        if (!rooms?.length) continue;
        const nightly = Math.min(...rooms.map((room) => room.pricePerNightCents));
        if (minPrice !== undefined && nightly < minPrice) continue;
        if (maxPrice !== undefined && nightly > maxPrice) continue;
        const rating = hotel.averageRating ?? null;
        if (minRating !== undefined && (rating === null || rating < minRating)) continue;
        partial.push({
          nightly,
          rating,
          enoughRooms: false,
          partlyFree: true,
          item: {
            ...this.baseItem(hotel, place),
            freeRooms: 0,
            enoughRooms: false,
            nights,
            cheapestTotalCents: null,
            currency: PLATFORM_CURRENCY,
            partlyFree: true,
            freeRanges: distinctRanges(rooms.flatMap((room) => room.freeRanges)),
          },
        });
      }
    }
    this.sortMatches(matches, sort, order);
    this.sortMatches(partial, sort, order);
    return { matches, partial };
  }

  /**
   * HTL-12: price is the nightly figure the range filters on; rating is the hotel's average review rating. Ties fall
   * back to name then id, so pages never repeat or skip a hotel. Unrated hotels are last for BOTH rating directions
   * (a descending list must not start with "no rating"). In the partly available list, hotels with fewer free rooms
   * than requested come before partly free ones, whatever the sort.
   */
  private sortMatches(matches: SearchMatch[], sort: HotelSortBy, order: HotelSortOrder): void {
    const direction = order === HotelSortOrder.DESC ? -1 : 1;
    matches.sort((a, b) => {
      if (a.partlyFree !== b.partlyFree) return a.partlyFree ? 1 : -1;
      if (a.enoughRooms !== b.enoughRooms) return a.enoughRooms ? -1 : 1;
      if (sort === HotelSortBy.RATING) {
        if (a.rating !== b.rating) {
          if (a.rating === null) return 1;
          if (b.rating === null) return -1;
          return (a.rating - b.rating) * direction;
        }
      } else if (a.nightly !== b.nightly) {
        return (a.nightly - b.nightly) * direction;
      }
      return a.item.name.localeCompare(b.item.name) || a.item.id.localeCompare(b.item.id);
    });
  }

  private baseItem(
    hotel: { _id: { toString(): string }; name: string; cityId: string; countryCode: string; starRating: number },
    place: { cityNames: Map<string, string>; countryName: string },
  ) {
    return {
      id: hotel._id.toString(),
      name: hotel.name,
      cityId: hotel.cityId,
      cityName: place.cityNames.get(hotel.cityId) ?? hotel.cityId,
      countryCode: hotel.countryCode,
      countryName: place.countryName,
      starRating: hotel.starRating,
    };
  }

  /** Business rules of the query (field-level 400s). Dates are YYYY-MM-DD so string comparison is date comparison. */
  private assertRules(query: HotelSearchQueryDto, now: Date): void {
    const details: FieldError[] = [];
    if (!query.cityId && !query.countryCode) {
      details.push({ field: 'cityId', message: 'Provide cityId or countryCode' });
    } else if (query.cityId && query.countryCode) {
      details.push({ field: 'countryCode', message: 'Provide either cityId or countryCode, not both' });
    }
    if (query.checkOut <= query.checkIn) details.push({ field: 'checkOut', message: 'checkOut must be after checkIn' });
    if (query.checkIn < todayUtc(now)) details.push({ field: 'checkIn', message: 'checkIn cannot be in the past' });
    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
      details.push({ field: 'minPrice', message: 'minPrice must not be greater than maxPrice' });
    }
    if (details.length > 0) throw new BadRequestException({ message: 'Validation failed', details });
  }

  private async resolvePlace(query: HotelSearchQueryDto): Promise<{
    filter: { cityId: string } | { countryCode: string };
    cityNames: Map<string, string>;
    countryName: string;
  }> {
    if (query.cityId) {
      const city = await this.referenceData.findCityById(query.cityId);
      if (!city) throw this.unknown('cityId', 'cityId must be a seeded city id');
      const country = await this.referenceData.findCountryById(city.country_code);
      return {
        filter: { cityId: city.city_id },
        cityNames: new Map([[city.city_id, city.name]]),
        countryName: country?.name ?? city.country_code,
      };
    }
    const country = await this.referenceData.findCountryById(query.countryCode as string);
    if (!country) throw this.unknown('countryCode', 'countryCode must be a seeded country code');
    const cities = await this.referenceData.listCitiesByCountry(country.code);
    return {
      filter: { countryCode: country.code },
      cityNames: new Map(cities.map((c) => [c.city_id, c.name])),
      countryName: country.name,
    };
  }

  private unknown(field: string, message: string): BadRequestException {
    return new BadRequestException({ message: 'Validation failed', details: [{ field, message }] });
  }
}
