import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationAuthorityStatus, CertificationAuthorityType } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AuthorityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CertificationAuthorityStatus })
  @IsOptional()
  @IsEnum(CertificationAuthorityStatus)
  status?: CertificationAuthorityStatus;

  @ApiPropertyOptional({ enum: CertificationAuthorityType })
  @IsOptional()
  @IsEnum(CertificationAuthorityType)
  type?: CertificationAuthorityType;

  @ApiPropertyOptional({ description: 'Case-insensitive match against name/shortName/code.' })
  @IsOptional()
  @IsString()
  q?: string;
}
