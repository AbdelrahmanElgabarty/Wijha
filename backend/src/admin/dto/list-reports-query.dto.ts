import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsIn, IsOptional } from 'class-validator';
import { ContentType, PaginationDto } from '../../common';

export const REPORT_LIST_STATES = ['OPEN', 'RESOLVED'] as const;
export type ReportListState = (typeof REPORT_LIST_STATES)[number];

/** Final test B1: the reports page shows open or resolved reports, optionally of one content type. */
export class ListReportsQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    enum: REPORT_LIST_STATES,
    default: 'OPEN',
    description: 'OPEN (default, newest first) or RESOLVED (dismissed, hidden or deleted; most recently resolved first).',
  })
  @IsOptional()
  @IsIn(REPORT_LIST_STATES, { message: `state must be one of: ${REPORT_LIST_STATES.join(', ')}` })
  state?: ReportListState;

  @ApiPropertyOptional({ enum: ContentType, description: 'Only reports on this kind of content.' })
  @IsOptional()
  @IsEnum(ContentType, { message: `targetType must be one of: ${Object.values(ContentType).join(', ')}` })
  targetType?: ContentType;
}
