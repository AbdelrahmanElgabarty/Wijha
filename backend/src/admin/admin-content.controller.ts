import { Controller, Delete, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthenticatedUser, CurrentUser, ErrorResponseDto, Role, Roles } from '../common';
import { AdminContentService } from './admin-content.service';
import { ContentTargetParamsDto } from './dto/content-target-params.dto';

@ApiTags('admin')
@ApiCookieAuth()
@Roles(Role.ADMIN)
@Controller('admin/content')
@ApiUnauthorizedResponse({ type: ErrorResponseDto, description: 'Not logged in.' })
@ApiForbiddenResponse({ type: ErrorResponseDto, description: 'Caller is not an ADMIN.' })
export class AdminContentController {
  constructor(private readonly content: AdminContentService) {}

  @Post(':type/:id/hide')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Hide any post, comment, review or itinerary directly (ADMIN only)',
    description:
      'GEN-10: hides the target without a report, through the same code path as resolving a report with HIDE, so it ' +
      'disappears from every public list and page and stays visible only to its author and admins. A hidden hotel review ' +
      'no longer counts in the hotel rating. Hiding content that is already hidden succeeds again. Every call is audit-logged (CONTENT_HIDDEN).',
  })
  @ApiNoContentResponse({ description: 'Hidden.' })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: 'The target does not exist.' })
  hide(@CurrentUser() actor: AuthenticatedUser, @Param() params: ContentTargetParamsDto): Promise<void> {
    return this.content.hide(actor, params.type, params.id);
  }

  @Delete(':type/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete any post, comment or itinerary directly (ADMIN only)',
    description:
      'GEN-10: deletes the target outright, independent of any report. A post delete cascades its comments, ' +
      'likes and images (same as the author deleting their own post). A hotel review is deleted and the hotel rating recalculated. Every call is audit-logged.',
  })
  @ApiNoContentResponse({ description: 'Deleted.' })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: 'The target does not exist.' })
  remove(@CurrentUser() actor: AuthenticatedUser, @Param() params: ContentTargetParamsDto): Promise<void> {
    return this.content.delete(actor, params.type, params.id);
  }
}
