import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionDifficulty, QuestionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CaseStudySubQuestionDto, QuestionOptionInputDto } from './question-option-input.dto';

/**
 * Milestone 07 §7/§8 — the envelope is common to every type; the
 * type-specific payload fields below are validated together by
 * `question-content.validator.ts#validateQuestionContent`, not by
 * class-validator decorators alone (a discriminated-union content shape
 * does not map cleanly onto class-validator). `bankId` fixes which
 * ownership domain and RLS scope the question lands in (resolved from the
 * bank, not from this DTO) — never trust a client-sent owner type (brief
 * §19).
 */
export class CreateQuestionDto {
  @ApiProperty()
  @IsString()
  bankId!: string;

  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  type!: QuestionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @ApiPropertyOptional({
    description:
      'The question text. Required for every type except case_study (which uses scenarioContent + subQuestions instead).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  text?: string;

  @ApiPropertyOptional({
    description: 'Scenario/case-study narrative content (required for scenario, case_study).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(16000)
  scenarioContent?: string;

  @ApiPropertyOptional({
    type: [QuestionOptionInputDto],
    description: 'single_choice, multiple_select, matching, ordering, and optionally scenario.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuestionOptionInputDto)
  options?: QuestionOptionInputDto[];

  @ApiPropertyOptional({ description: 'true_false only.' })
  @IsOptional()
  @IsBoolean()
  correctAnswer?: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'fill_blank only — one or more accepted answers.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  acceptedAnswers?: string[];

  @ApiPropertyOptional({
    description:
      'short_answer only — evaluation guidance preserved for a future examination scoring engine; not evaluated here.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  rubric?: string;

  @ApiPropertyOptional({ type: [CaseStudySubQuestionDto], description: 'case_study only.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CaseStudySubQuestionDto)
  subQuestions?: CaseStudySubQuestionDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  explanation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  referenceSource?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  marks?: number;

  @ApiPropertyOptional({ enum: QuestionDifficulty })
  @IsOptional()
  @IsEnum(QuestionDifficulty)
  difficulty?: QuestionDifficulty;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Image/media storage references — no new storage service is provisioned here (brief §8).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  mediaRefs?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7200)
  estimatedTimeSeconds?: number;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @ApiPropertyOptional({ description: 'Exam domain / knowledge area free-text tag.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domainTag?: string;
}
