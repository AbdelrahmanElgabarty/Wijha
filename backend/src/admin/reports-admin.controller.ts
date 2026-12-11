import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiPaginatedResponse, AuthenticatedUser, CurrentUser, ErrorResponseDto, Role, Roles } from '../common';
import { ListReportsQueryDto } from './dto/list-reports-query.dto';
import { ReportIdParamsDto } from './dto/report-id-params.dto';
import { ReportRowDto } from './dto/report-row.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { ReportsAdminService } from './reports-admin.service';

@ApiTags('admin')
@ApiCookieAuth()
@Roles(Role.ADMIN)
@Controller('admin/reports')
@ApiUnauthorizedResponse({ type: ErrorResponseDto, description: 'Not logged in.' })
@ApiForbiddenResponse({ type: ErrorResponseDto, description: 'Caller is not an ADMIN.' })
export class ReportsAdminController {
  constructor(private readonly reportsAdmin: ReportsAdminService) {}

  @Get()
  @ApiOperation({
    summary: 'List open reports, newest first, or resolved ones (ADMIN only)',
    description:
      'GEN-10, final test B1: state=OPEN (default) or RESOLVED, optional targetType. Each row carries the reporter\'s name, ' +
      'the reported content (title or excerpt, author, rating for a review, hidden or deleted, the page it is on) and the number of open reports on it.',
  })
  @ApiPaginatedResponse(ReportRowDto)
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'Invalid page, limit, state or targetType.' })
  list(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListReportsQueryDto) {
    return this.reportsAdmin.list(actor, query);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Resolve a report: dismiss it, hide the content, or delete it (ADMIN only)',
    description:
      'GEN-10: atomic on the report itself (resolving an already-resolved report is rejected with 409). ' +
      'HIDE/DELETE also apply to the reported content; a hotel review is hidden or deleted and the hotel rating recalculated. ' +
      'If hiding or deleting the content fails, the report stays OPEN so the admin can retry. Every resolution is audit-logged.',
  })
  @ApiOkResponse({ type: ReportRowDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'Invalid resolution value.' })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: 'Report not found.' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'Report is already resolved.' })
  resolve(
    @CurrentUser() actor: AuthenticatedUser,
    @Param() params: ReportIdParamsDto,
    @Body() dto: ResolveReportDto,
  ) {
    return this.reportsAdmin.resolve(actor, params.id, dto);
  }
}
