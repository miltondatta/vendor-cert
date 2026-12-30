import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OptionalFlag, OptionalInt, OptionalNumber, OptionalText } from './nullable.decorators';
import { TemplateDomainInputDto, TemplateSectionInputDto } from './template-structure.dto';

/**
 * Task 2.3–2.5 — edits a draft, or reopens a returned version. A value left
 * out is unchanged and null clears it: a template must be able to say "no
 * value" instead of zero. `domains` and `sections`, when present, replace the
 * version's whole set.
 */
export class UpdateTemplateVersionDto {
  @ApiProperty({ description: 'The revisionCounter this edit is based on.' })
  @IsInt()
  @Min(0)
  revision!: number;

  @OptionalText(100)
  label?: string | null;

  @OptionalText(2000)
  changeSummary?: string | null;

  @OptionalInt()
  totalQuestions?: number | null;

  @OptionalInt()
  totalMarks?: number | null;

  @OptionalInt()
  minQuestions?: number | null;

  @OptionalInt()
  maxQuestions?: number | null;

  @OptionalInt()
  scoredQuestions?: number | null;

  @OptionalInt()
  unscoredQuestions?: number | null;

  @OptionalInt(1)
  durationMinutes?: number | null;

  @OptionalInt()
  sectionCount?: number | null;

  @ApiPropertyOptional({ enum: QuestionType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(QuestionType, { each: true })
  questionTypes?: QuestionType[] | null;

  @OptionalText(100)
  deliveryMode?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  languages?: string[] | null;

  @OptionalText(100)
  navigationMode?: string | null;

  @OptionalFlag()
  allowBreaks?: boolean | null;

  @OptionalText(100)
  scoringMethod?: string | null;

  @OptionalNumber(9999.99)
  passingScore?: number | null;

  @OptionalText(50)
  passingScoreUnit?: string | null;

  @OptionalFlag()
  negativeMarkingEnabled?: boolean | null;

  @OptionalNumber(1, 3)
  negativeMarkingFraction?: number | null;

  @OptionalFlag()
  partialCreditAllowed?: boolean | null;

  @ApiPropertyOptional({ type: [TemplateDomainInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TemplateDomainInputDto)
  domains?: TemplateDomainInputDto[];

  @ApiPropertyOptional({ type: [TemplateSectionInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TemplateSectionInputDto)
  sections?: TemplateSectionInputDto[];
}
