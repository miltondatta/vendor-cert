import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

/** Milestone 06 §11 — search/filter for the public, platform-owned catalog. */
export class CertificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  level?: string;

  @ApiPropertyOptional({
    enum: CertificationStatus,
    description:
      'Defaults to "active" for the public catalog browse route when omitted — see CertificationsService.list.',
  })
  @IsOptional()
  @IsEnum(CertificationStatus)
  status?: CertificationStatus;

  @ApiPropertyOptional({
    description: 'Case-insensitive keyword match against name/code/description.',
  })
  @IsOptional()
  @IsString()
  q?: string;
}
