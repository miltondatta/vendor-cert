import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { QuestionDifficulty } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/**
 * Milestone 07 §6. `ownerType`/`academyId` are never accepted here —
 * `QuestionBanksService` hardcodes them server-side depending on which
 * controller (academy-scoped vs `/platform-admin/...`) called it, exactly
 * like Milestone 06's `CreateCertificationDto`/`CreateAcademyCertificationDto`
 * split.
 */
export class CreateQuestionBankDto {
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
  categoryId?: string;

  @ApiPropertyOptional({
    description: "The certification this bank's questions are associated with.",
  })
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional({ enum: QuestionDifficulty })
  @IsOptional()
  @IsEnum(QuestionDifficulty)
  defaultDifficulty?: QuestionDifficulty;

  @ApiPropertyOptional({
    description:
      'Minimum number of distinct reviewers a question in this bank needs before publication (policy only — see MILESTONE_07_REPORT.md §1; not yet enforced by a count check).',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  minReviewers?: number;
}
