import { ApiPropertyOptional } from '@nestjs/swagger';
import { SourceCheckResult } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class SourceCheckQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;

  @ApiPropertyOptional({ enum: SourceCheckResult })
  @IsOptional()
  @IsEnum(SourceCheckResult)
  result?: SourceCheckResult;
}
