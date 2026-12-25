import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExaminationStatus, ExaminationType, ExaminationVersionStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class ExaminationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional({ enum: ExaminationType })
  @IsOptional()
  @IsEnum(ExaminationType)
  examinationType?: ExaminationType;

  @ApiPropertyOptional({ enum: ExaminationStatus, description: 'Operational status.' })
  @IsOptional()
  @IsEnum(ExaminationStatus)
  status?: ExaminationStatus;

  @ApiPropertyOptional({
    enum: ExaminationVersionStatus,
    description:
      "Current version's content/review status — the pending-reviews queue is this filtered to in_review.",
  })
  @IsOptional()
  @IsEnum(ExaminationVersionStatus)
  versionStatus?: ExaminationVersionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewerId?: string;

  @ApiPropertyOptional({ description: 'Free-text search over the examination name.' })
  @IsOptional()
  @IsString()
  q?: string;
}
