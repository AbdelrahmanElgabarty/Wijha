import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOperation,
} from '@nestjs/swagger';
import {
  ApiPaginatedResponse,
  AuthenticatedUser,
  CurrentUser,
  ErrorResponseDto,
  PaginationDto,
} from '../common';
import { ItineraryIdParamDto } from './dto/itinerary-id-param.dto';
import {
  SaveFlightDto,
  SaveHotelDto,
  SavedItemDto,
  SavedItemParamDto,
} from './dto/saved-items.dto';
import { ApiBadRequest, ApiNotFound, UserRoutes } from './itineraries.swagger';
import { ItinerarySavedItemsService } from './itinerary-saved-items.service';
import { SavedItemKind } from './schemas/itinerary-saved-item.schema';

// ITN-25 (hotels) and ITN-26 (flights): save to the owner's itinerary, list, and remove. Ownership is checked in the
// service; someone else's itinerary answers 404.
@UserRoutes('itineraries')
@Controller('itineraries')
export class ItinerarySavedItemsController {
  constructor(private readonly saved: ItinerarySavedItemsService) {}

  @Post(':id/saved-hotels')
  @ApiOperation({
    summary: 'Save a hotel for one city stay of my itinerary - ITN-25 (save)',
    description:
      'The stay dates come from the itinerary (check-in = first day of the city group, check-out = the day after its last day). The hotel must be active and in the city of that stay. Saved hotels are a shortlist: they do not count in the budget and are not in the public view, clones or the PDF. At most 50 per itinerary.',
  })
  @ApiCreatedResponse({ type: SavedItemDto })
  @ApiBadRequest(
    'Invalid id, hotelId or fromDayNumber; no city group starts on that day; the hotel is not in the city of that stay; or an unknown field',
  )
  @ApiNotFound('No such itinerary of mine, or no such active hotel')
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description:
      'This hotel is already saved for this stay, or 50 hotels are already saved',
  })
  saveHotel(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ItineraryIdParamDto,
    @Body() dto: SaveHotelDto,
  ) {
    return this.saved.saveHotel(user, params.id, dto);
  }

  @Get(':id/saved-hotels')
  @ApiOperation({
    summary: 'List the hotels I saved to my itinerary - ITN-25',
    description:
      'Oldest first, one page at a time (page 1 and 10 per page by default, at most 50).',
  })
  @ApiPaginatedResponse(SavedItemDto)
  @ApiBadRequest('id is not a valid id, or page or limit is out of range')
  @ApiNotFound('No such itinerary of mine')
  listHotels(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ItineraryIdParamDto,
    @Query() query: PaginationDto,
  ) {
    return this.saved.list(user, params.id, SavedItemKind.HOTEL, query);
  }

  @Delete(':id/saved-hotels/:savedId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a saved hotel from my itinerary - ITN-25 (remove)',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiBadRequest('id or savedId is not a valid id')
  @ApiNotFound(
    'No such saved hotel on this itinerary of mine (someone else’s, unknown, already removed, or a saved flight)',
  )
  removeHotel(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: SavedItemParamDto,
  ) {
    return this.saved.remove(
      user,
      params.id,
      params.savedId,
      SavedItemKind.HOTEL,
    );
  }

  @Post(':id/saved-flights')
  @ApiOperation({
    summary: 'Save a flight to my itinerary - ITN-26 (save)',
    description:
      'Saved flights are a shortlist: they do not count in the budget and are not in the public view, clones or the PDF. At most 50 per itinerary.',
  })
  @ApiCreatedResponse({ type: SavedItemDto })
  @ApiBadRequest('Invalid id or flightId, or an unknown field')
  @ApiNotFound('No such itinerary of mine, or no such flight')
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description:
      'This flight is already saved, or 50 flights are already saved',
  })
  saveFlight(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ItineraryIdParamDto,
    @Body() dto: SaveFlightDto,
  ) {
    return this.saved.saveFlight(user, params.id, dto);
  }

  @Get(':id/saved-flights')
  @ApiOperation({
    summary: 'List the flights I saved to my itinerary - ITN-26',
    description:
      'Oldest first, one page at a time (page 1 and 10 per page by default, at most 50).',
  })
  @ApiPaginatedResponse(SavedItemDto)
  @ApiBadRequest('id is not a valid id, or page or limit is out of range')
  @ApiNotFound('No such itinerary of mine')
  listFlights(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: ItineraryIdParamDto,
    @Query() query: PaginationDto,
  ) {
    return this.saved.list(user, params.id, SavedItemKind.FLIGHT, query);
  }

  @Delete(':id/saved-flights/:savedId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a saved flight from my itinerary - ITN-26 (remove)',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiBadRequest('id or savedId is not a valid id')
  @ApiNotFound(
    'No such saved flight on this itinerary of mine (someone else’s, unknown, already removed, or a saved hotel)',
  )
  removeFlight(
    @CurrentUser() user: AuthenticatedUser,
    @Param() params: SavedItemParamDto,
  ) {
    return this.saved.remove(
      user,
      params.id,
      params.savedId,
      SavedItemKind.FLIGHT,
    );
  }
}
