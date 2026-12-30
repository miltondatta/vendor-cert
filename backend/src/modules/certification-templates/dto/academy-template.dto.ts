import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationTemplateStatus } from '@prisma/client';
import { IsEnum, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class AcademyTemplateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the title.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  q?: string;

  @ApiPropertyOptional({ enum: ['academy_custom', 'academy_adapted'] })
  @IsOptional()
  @IsIn(['academy_custom', 'academy_adapted'])
  kind?: 'academy_custom' | 'academy_adapted';

  @ApiPropertyOptional({ enum: CertificationTemplateStatus })
  @IsOptional()
  @IsEnum(CertificationTemplateStatus)
  status?: CertificationTemplateStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  certificationId?: string;
}

export class RenameTemplateDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;
}

/** Neither the owner nor the kind is accepted: both follow from the route. */
export class CreateAcademyTemplateDto extends RenameTemplateDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  certificationId!: string;
}

export class AdaptTemplateDto extends RenameTemplateDto {
  @ApiProperty({ description: 'The official template.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  templateId!: string;

  @ApiProperty({ description: 'The exact official version. It never changes afterwards.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  templateVersionId!: string;
}

export class DismissUpdateDto {
  @ApiProperty({ description: 'The official version the Academy does not want to be reminded of.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  versionId!: string;
}
