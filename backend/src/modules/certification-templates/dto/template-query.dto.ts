import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationTemplateStatus, TemplateVersionStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class TemplateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the title, a code or the certification’s name.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({ enum: CertificationTemplateStatus })
  @IsOptional()
  @IsEnum(CertificationTemplateStatus)
  status?: CertificationTemplateStatus;

  @ApiPropertyOptional({
    enum: TemplateVersionStatus,
    description: 'Templates with a version in this state.',
  })
  @IsOptional()
  @IsEnum(TemplateVersionStatus)
  versionStatus?: TemplateVersionStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;
}
