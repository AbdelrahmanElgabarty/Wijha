import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContentType, ReportStatus } from '../../common';

/** Final test B1: what was reported, so the admin can judge it without opening it elsewhere. */
export class ReportTargetDto {
  @ApiProperty({ description: 'false when the content was deleted since (by its author or an admin).' })
  exists: boolean;

  @ApiProperty({ description: 'true when the content is hidden (GEN-10).' })
  isHidden: boolean;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'Three days in Cairo',
    description: 'Post or itinerary title; for a comment the post it is on; for a review the hotel name.',
  })
  title: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'We started at the pyramids…',
    description: 'The start of the post text, the comment or the review (at most 300 characters).',
  })
  excerpt: string | null;

  @ApiProperty({ nullable: true, type: Number, example: 2, description: 'A review\'s star rating; null for other content.' })
  rating: number | null;

  @ApiProperty({ nullable: true, type: String, example: 'Mona Adel', description: 'The content author\'s name.' })
  authorName: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '674a1b2c3d4e5f6a7b8c9d11',
    description: 'Where the content is shown: the post id for a post or comment, the hotel id for a review, the itinerary id.',
  })
  pageId: string | null;
}

export class ReportRowDto {
  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0e' })
  id: string;

  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d0f', description: 'The user who reported.' })
  reporterId: string;

  @ApiProperty({ enum: ContentType })
  targetType: ContentType;

  @ApiProperty({ example: '674a1b2c3d4e5f6a7b8c9d10' })
  targetId: string;

  @ApiProperty({ example: 'This post contains spam links.' })
  reason: string;

  @ApiProperty({ enum: ReportStatus, example: ReportStatus.OPEN })
  status: ReportStatus;

  @ApiProperty({ example: '2026-11-19T10:00:00.000Z' })
  createdAt: string;

  @ApiPropertyOptional({ example: '2026-11-20T09:00:00.000Z', description: 'When a resolved report was resolved.' })
  resolvedAt?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Ziad Hassan', description: 'The reporter\'s name (list only).' })
  reporterName?: string | null;

  @ApiPropertyOptional({ type: ReportTargetDto, description: 'The reported content (list only).' })
  target?: ReportTargetDto;

  @ApiPropertyOptional({ example: 2, description: 'Open reports on the same content, this one included (list only).' })
  openReportsOnTarget?: number;
}

export function toReportRow(report: {
  _id: unknown;
  reporterId: unknown;
  targetType: ContentType;
  targetId: unknown;
  reason: string;
  status: ReportStatus;
  createdAt?: Date;
  updatedAt?: Date;
}): ReportRowDto {
  return {
    id: String(report._id),
    reporterId: String(report.reporterId),
    targetType: report.targetType,
    targetId: String(report.targetId),
    reason: report.reason,
    status: report.status,
    createdAt: (report.createdAt ?? new Date()).toISOString(),
    ...(report.status !== ReportStatus.OPEN && report.updatedAt ? { resolvedAt: report.updatedAt.toISOString() } : {}),
  };
}
