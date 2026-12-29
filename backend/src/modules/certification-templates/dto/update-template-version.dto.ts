import { ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { TemplateDomainInputDto, TemplateSectionInputDto } from './template-structure.dto';

/**
 * Task 2.3/2.4/2.5 — "Edit values and structure"
 * (`PATCH /platform-admin/certification-templates/:id/versions/:vid`).
 * Only reachable while the version is `draft` (the database's own
 * immutability trigger is the final word on this, not just this DTO).
 * `domains`/`sections`, when present, replace the version's whole set —
 * the simplest semantics that still satisfies "a submitted version cannot
 * be modified in place" without needing per-row CRUD endpoints Task 2.10
 * never actually asks for.
 */
export class UpdateTemplateVersionDto {
  @ApiPropertyOptional({
    description: 'The version`s current revisionCounter — optimistic concurrency.',
  })
  @IsInt()
  @Min(0)
  revision!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  changeSummary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  totalQuestions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  minQuestions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  maxQuestions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  scoredQuestions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  unscoredQuestions?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  durationMinutes?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sectionCount?: number;

  @ApiPropertyOptional({ enum: QuestionType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(QuestionType, { each: true })
  questionTypes?: QuestionType[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  deliveryMode?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  languages?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  navigationMode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowBreaks?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  scoringMethod?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  passingScore?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  passingScoreUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  negativeMarkingEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  negativeMarkingFraction?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  partialCreditAllowed?: boolean;

  @ApiPropertyOptional({ type: [TemplateDomainInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateDomainInputDto)
  domains?: TemplateDomainInputDto[];

  @ApiPropertyOptional({ type: [TemplateSectionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateSectionInputDto)
  sections?: TemplateSectionInputDto[];
}
