import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

/**
 * Milestone 07 §8/§7 — one row of `QuestionOption`. Shape is shared across
 * every option-bearing type; `question-content.validator.ts` enforces
 * which fields each `QuestionType` actually requires (brief: "each
 * question type must have its own validation rules").
 */
export class QuestionOptionInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  label!: string;

  @ApiPropertyOptional({
    description: 'Single/Multiple Select, Ordering (always true — every item participates).',
  })
  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;

  @ApiPropertyOptional({ description: 'Ordering: the correct sequence position (0-based).' })
  @IsOptional()
  @IsInt()
  order?: number;

  @ApiPropertyOptional({
    description: 'Matching: groups a left/right pair — two options share the same matchKey.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  matchKey?: string;
}

export class CaseStudySubQuestionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  text!: string;

  @ApiPropertyOptional({ type: [QuestionOptionInputDto] })
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionInputDto)
  options?: QuestionOptionInputDto[];
}
