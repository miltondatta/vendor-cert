import { ApiProperty, ApiPropertyOptional, OmitType, PartialType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CreateBlueprintDto } from './create-blueprint.dto';
import { CreateExaminationDto } from './create-examination.dto';

/** The Academy's own values. What is left out is taken from the template. */
export class TemplateSettingsDto extends PartialType(CreateBlueprintDto) {}

/** Questions or marks of one domain. What is left out follows from the marks of each question or the total. */
export class DomainAllocationDto {
  @ApiProperty({ description: 'The name of a domain of the template.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  domain!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  questions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99999.99)
  marks?: number;
}

/**
 * The certification follows from the template. No template content is accepted
 * here: the server reads the version itself (API design doc §6).
 */
export class CreateFromTemplateDto extends OmitType(CreateExaminationDto, [
  'certificationId',
  'blueprint',
] as const) {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  templateId!: string;

  @ApiProperty({ description: 'The exact version. It is never replaced by a newer one.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  templateVersionId!: string;

  @ApiPropertyOptional({ type: TemplateSettingsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TemplateSettingsDto)
  settings?: TemplateSettingsDto;

  @ApiPropertyOptional({
    enum: ['full', 'short', 'domain'],
    default: 'full',
    description:
      'full: as the template. short: fewer questions, decided by the Academy. domain: chosen domains with a number of questions or marks for each.',
  })
  @IsOptional()
  @IsIn(['full', 'short', 'domain'])
  format?: 'full' | 'short' | 'domain';

  @ApiPropertyOptional({
    type: [DomainAllocationDto],
    description: 'Needed for `domain`, possible for the others. Gives one section for each domain.',
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => DomainAllocationDto)
  allocation?: DomainAllocationDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000)
  marksPerQuestion?: number;

  @ApiPropertyOptional({
    type: [String],
    description:
      'With an allocation: draw the questions of each domain from these banks at publication. Without it, questions are chosen by hand.',
  })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  drawFromBankIds?: string[];
}

/** The same choices before anything is created. */
export class PlanFromTemplateDto extends PickType(CreateFromTemplateDto, [
  'templateId',
  'templateVersionId',
  'settings',
  'format',
  'allocation',
  'marksPerQuestion',
  'drawFromBankIds',
] as const) {}

export class SaveAsTemplateDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;
}
