import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExaminationType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CreateBlueprintDto } from './create-blueprint.dto';

/**
 * Milestone 08 §7. `academyId`/`authorId`/`status` are never accepted here —
 * `ExaminationsService` always sets them server-side (brief §20: never
 * trust client-provided academy id / creator id / status). Creating an
 * Examination does not create its first blueprint — that is a separate,
 * explicit `POST .../blueprints` call (brief §18's own route split).
 */
export class CreateExaminationDto {
  @ApiProperty({ description: 'The certification this examination prepares candidates for.' })
  @IsString()
  certificationId!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ enum: ExaminationType })
  @IsEnum(ExaminationType)
  examinationType!: ExaminationType;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;

  @ApiPropertyOptional({ type: CreateBlueprintDto, description: 'The settings of version 1.' })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreateBlueprintDto)
  blueprint?: CreateBlueprintDto;
}
