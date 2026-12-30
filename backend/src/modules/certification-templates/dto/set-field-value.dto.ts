import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateFieldState } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Task 2.10 — `PUT …/:vid/fields/:path/evidence`. Declares where a field's
 * value comes from, or why it has none. A `known` official value needs an
 * official document; a value the platform proposes itself is recorded as
 * `platform_recommendation` and stays marked as such. `ai_extracted` and
 * `academy_setting` cannot be entered by hand.
 */
export class SetFieldValueDto {
  @ApiProperty({ enum: TemplateFieldState })
  @IsEnum(TemplateFieldState)
  state!: TemplateFieldState;

  @ApiPropertyOptional({
    enum: ['official_source', 'platform_recommendation'],
    default: 'official_source',
  })
  @IsOptional()
  @IsIn(['official_source', 'platform_recommendation'])
  origin?: 'official_source' | 'platform_recommendation';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({
    description: 'Adds this document as evidence. Needed once for a known official value.',
  })
  @IsOptional()
  @IsString()
  sourceDocumentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  pageOrSection?: string;

  @ApiPropertyOptional({ description: 'A short quotation. Only platform staff see it.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  quotation?: string;
}
