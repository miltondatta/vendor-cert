import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationTemplateStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class TemplateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CertificationTemplateStatus })
  @IsOptional()
  @IsEnum(CertificationTemplateStatus)
  status?: CertificationTemplateStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;
}
