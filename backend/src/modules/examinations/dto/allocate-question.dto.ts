import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty, QuestionSelectionMethod, QuestionType } from '@prisma/client';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';

/**
 * Milestone 08 §11/§18 — one endpoint, a discriminated body, rather than a
 * separate named "pools" resource the brief's own §18 route list never
 * lists (MILESTONE_08_REPORT.md §1): `selectionMethod: 'manual'` pins an
 * exact question + version directly into an `ExaminationQuestion` row;
 * `'rule_based'` instead stores an `ExaminationQuestionPool` rule, resolved
 * into concrete pinned rows only at publish time. Full discriminated-field
 * validation (which fields each mode actually requires) happens in
 * `ExaminationAllocationsService`, the same style as
 * `question-content.validator.ts`'s per-type checks.
 */
export class AllocateQuestionDto {
  @ApiProperty({ enum: QuestionSelectionMethod })
  @IsEnum(QuestionSelectionMethod)
  selectionMethod!: QuestionSelectionMethod;

  @ApiPropertyOptional({ description: 'Required for both modes.' })
  @IsOptional()
  @IsString()
  sectionId?: string;

  // --- manual ---
  @ApiPropertyOptional({ description: 'Required when selectionMethod = manual.' })
  @ValidateIf((o) => o.selectionMethod === 'manual')
  @IsString()
  questionId?: string;

  @ApiPropertyOptional({
    description:
      "Optional even for manual: defaults to the question's current published version if omitted.",
  })
  @IsOptional()
  @IsString()
  questionVersionId?: string;

  @ApiPropertyOptional({
    description: 'Required for manual; the per-drawn-question mark for rule_based.',
  })
  @ValidateIf((o) => o.selectionMethod === 'manual')
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  marks?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  domainTag?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sequence?: number;

  // --- rule_based ---
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  label?: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Required for rule_based: the question banks eligible for this rule.',
  })
  @ValidateIf((o) => o.selectionMethod === 'rule_based')
  @IsArray()
  @IsString({ each: true })
  bankIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  domainTags?: string[];

  @ApiPropertyOptional({ enum: QuestionDifficulty, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(QuestionDifficulty, { each: true })
  difficulties?: QuestionDifficulty[];

  @ApiPropertyOptional({ enum: QuestionType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(QuestionType, { each: true })
  types?: QuestionType[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ description: 'Required for rule_based.' })
  @ValidateIf((o) => o.selectionMethod === 'rule_based')
  @IsInt()
  @Min(1)
  drawCount?: number;

  @ApiPropertyOptional({
    description: 'Required for rule_based: the marks each question drawn by this rule is worth.',
  })
  @ValidateIf((o) => o.selectionMethod === 'rule_based')
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  marksPerQuestion?: number;
}
