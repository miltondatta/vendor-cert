import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AcademyCertificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CertificationStatus })
  @IsOptional()
  @IsEnum(CertificationStatus)
  status?: CertificationStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  level?: string;

  @ApiPropertyOptional({
    description: 'Case-insensitive keyword match against name/code/description.',
  })
  @IsOptional()
  @IsString()
  q?: string;
}
