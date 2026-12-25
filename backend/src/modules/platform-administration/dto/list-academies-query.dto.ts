import { ApiPropertyOptional } from '@nestjs/swagger';
import { AcademyStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class ListAcademiesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AcademyStatus })
  @IsOptional()
  @IsEnum(AcademyStatus)
  status?: AcademyStatus;

  @ApiPropertyOptional({ description: 'Matches academy name (case-insensitive).' })
  @IsOptional()
  @IsString()
  q?: string;
}
