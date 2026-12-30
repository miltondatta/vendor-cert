import { ApiPropertyOptional } from '@nestjs/swagger';
import { SourceReviewTaskStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class ReviewTaskQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;

  @ApiPropertyOptional({ enum: SourceReviewTaskStatus })
  @IsOptional()
  @IsEnum(SourceReviewTaskStatus)
  status?: SourceReviewTaskStatus;
}
