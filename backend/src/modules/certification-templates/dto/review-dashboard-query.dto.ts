import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationTemplateStatus } from '@prisma/client';
import { IsEnum, IsISO8601, IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export const REVIEW_STATUSES = [
  'missing_date',
  'approaching',
  'due_today',
  'overdue',
  'under_review',
  'recently_reviewed',
  'on_track',
] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/** §7 — the monitoring dashboard's filters. */
export class ReviewDashboardQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional({ enum: REVIEW_STATUSES })
  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  reviewStatus?: ReviewStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dueFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dueTo?: string;

  @ApiPropertyOptional({ enum: CertificationTemplateStatus })
  @IsOptional()
  @IsEnum(CertificationTemplateStatus)
  templateStatus?: CertificationTemplateStatus;
}
