import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

const CLASSIFICATIONS = ['pass', 'fail', 'pending_manual_evaluation', 'incomplete'] as const;
const RELEASE_STATUSES = ['pending_review', 'approved', 'released', 'withheld'] as const;

/** Brief §4.10 — "search and filter results," academy-scoped. */
export class ResultsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  examinationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  candidateId?: string;

  @ApiPropertyOptional({ enum: CLASSIFICATIONS })
  @IsOptional()
  @IsIn(CLASSIFICATIONS)
  classification?: (typeof CLASSIFICATIONS)[number];

  @ApiPropertyOptional({ enum: RELEASE_STATUSES })
  @IsOptional()
  @IsIn(RELEASE_STATUSES)
  releaseStatus?: (typeof RELEASE_STATUSES)[number];
}
