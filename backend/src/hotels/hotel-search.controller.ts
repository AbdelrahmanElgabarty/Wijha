import { Controller, Get, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ErrorResponseDto, Public } from '../common';
import { HotelSearchQueryDto } from './dto/hotel-search-query.dto';
import { HotelSearchPageDto } from './dto/hotel-search-response.dto';
import { HotelSearchService } from './hotel-search.service';

/**
 * Registered BEFORE HotelsController in HotelsModule and kept apart from it, so a later `GET /hotels/:id`
 * (HTL-12) can never capture `search` as an id.
 */
@ApiTags('hotels')
@Controller('hotels')
export class HotelSearchController {
  constructor(private readonly search: HotelSearchService) {}

  @Get('search')
  @Public()
  @ApiOperation({
    summary: 'Search hotels by city or country, dates, guests and rooms, with price/rating filters (public) - HTL-11, HTL-12',
    description:
      'Send cityId OR countryCode, checkIn, checkOut (YYYY-MM-DD, checkOut after checkIn, checkIn not in the past), guests and optionally rooms (default 1). Returns ACTIVE hotels that have at least `rooms` rooms free for every night of the stay whose combined maximum occupancy covers the guests. ' +
      'HTL-12: optionally filter by an inclusive price per night in integer cents (minPrice/maxPrice, using the cheapest qualifying room or combination) and by a minimum average review rating (1-5, a hotel with no rating is excluded while minRating is set). Sort with sort=price|rating and order=asc|desc; price is the default and reproduces the original cheapest-first order, and unrated hotels are always last when sorting by rating. ' +
      'This only checks availability: nothing is held or booked. No match returns an empty list.',
  })
  @ApiOkResponse({ type: HotelSearchPageDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description:
      'Invalid query: neither or both of cityId/countryCode, unknown city or country, impossible date, checkOut not after checkIn, checkIn in the past, guests or rooms below 1, minPrice above maxPrice, minRating outside 1-5, non-integer price or an unknown sort/order value (field-level details)',
  })
  find(@Query() query: HotelSearchQueryDto): Promise<HotelSearchPageDto> {
    return this.search.search(query);
  }

  @Get('search/partly-available')
  @Public()
  @ApiOperation({
    summary: 'Hotels that are partly available for a search (public) - an addition beyond HTL-11',
    description:
      'The same query as GET /hotels/search, but it lists only the hotels that search leaves out because they do not fit the whole request: ' +
      'first those with at least one but fewer than `rooms` rooms free for the whole stay (enoughRooms false, cheapestTotalCents = nights x the cheapest single free room), ' +
      'then (Q4) those with no room free for the whole stay but some free for part of it (partlyFree true, freeRanges, cheapestTotalCents null), each group in the chosen sort. ' +
      'The price filters use the single-room or partly free room price; the rating filter applies as usual. Never mixed into GET /hotels/search, so that list follows HTL-11 exactly. ' +
      'An addition beyond the workbook, agreed by the team; the web page shows it in its own "Partly available for your dates" section.',
  })
  @ApiOkResponse({ type: HotelSearchPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'Invalid query: the same rules as GET /hotels/search (field-level details)' })
  findPartlyAvailable(@Query() query: HotelSearchQueryDto): Promise<HotelSearchPageDto> {
    return this.search.searchPartlyAvailable(query);
  }
}
