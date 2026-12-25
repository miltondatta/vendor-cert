import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty, QuestionType } from '@prisma/client';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MaxLength,
} from 'class-validator';

/**
 * Milestone 08 §10. `difficultyDistribution` is a small, validated map of
 * `QuestionDifficulty` keys to integer counts (e.g. `{ easy: 2, hard: 1 }`)
 * — a target this section's allocations are checked against at blueprint-
 * validate time, never the section's sole source of truth.
 */
export class CreateSectionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domainTag?: string;

  @ApiProperty({ description: "Display order among this blueprint's sections." })
  @IsInt()
  @Min(0)
  sequence!: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  questionCount!: number;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  marks!: number;

  @ApiPropertyOptional({
    type: Object,
    description: 'Target count per QuestionDifficulty, e.g. { "easy": 2, "medium": 3 }.',
  })
  @IsOptional()
  @IsObject()
  difficultyDistribution?: Partial<Record<QuestionDifficulty, number>>;

  @ApiPropertyOptional({ enum: QuestionType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(QuestionType, { each: true })
  questionTypeRestrictions?: QuestionType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  durationMinutes?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  mandatory?: boolean;
}
