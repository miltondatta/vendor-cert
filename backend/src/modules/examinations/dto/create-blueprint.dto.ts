import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EvaluationMethod, ExaminationDifficulty, PassingThresholdType } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EVALUATION_METHOD_VALUES } from '../examination-config';

/**
 * Milestone 08 §9/§13/§14 — the blueprint's own version-level config. Real,
 * validated, structured fields (brief §13's explicit "do not use arbitrary
 * unvalidated JSON as the sole source of truth"), not a config blob.
 * Sections/question allocations/pools are added afterward via their own
 * sub-resource endpoints, not in this payload.
 */
export class CreateBlueprintDto {
  @ApiProperty({ description: 'Target total question count for this blueprint.' })
  @IsInt()
  @Min(1)
  @Max(1000)
  totalQuestions!: number;

  @ApiProperty({ description: 'Target total marks for this blueprint.' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999.99)
  totalMarks!: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  @Max(10080)
  totalDurationMinutes!: number;

  @ApiProperty({ description: 'Pass mark (in the units passingThresholdType declares).' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  passingThreshold!: number;

  @ApiProperty({ enum: PassingThresholdType })
  @IsEnum(PassingThresholdType)
  passingThresholdType!: PassingThresholdType;

  @ApiPropertyOptional({ enum: ExaminationDifficulty, default: 'mixed' })
  @IsOptional()
  @IsEnum(ExaminationDifficulty)
  difficulty?: ExaminationDifficulty;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  randomizeQuestionOrder?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  randomizeOptionOrder?: boolean;

  @ApiPropertyOptional({
    description: 'How often a candidate may take it. Null means there is no limit.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  maxAttempts?: number | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  retakeEligible?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  attemptPolicyNote?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowPartialCredit?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  instructions?: string;

  @ApiPropertyOptional({
    enum: EVALUATION_METHOD_VALUES,
    description: 'Only the methods that the scoring engine applies.',
  })
  @IsOptional()
  @IsIn(EVALUATION_METHOD_VALUES)
  evaluationMethod?: EvaluationMethod;

  @ApiPropertyOptional({
    type: Object,
    description: 'For weighted_domain: the weight of each domain, together 100.',
  })
  @IsOptional()
  @IsObject()
  domainWeights?: Record<string, number>;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  negativeMarkingEnabled?: boolean;

  @ApiPropertyOptional({ description: 'The part of a question’s marks a wrong answer costs.' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(1)
  negativeMarkingFraction?: number | null;

  @ApiPropertyOptional({ description: 'UTC. Null removes it.' })
  @IsOptional()
  @IsDateString()
  availabilityStart?: string | null;

  @ApiPropertyOptional({ description: 'UTC. Null removes it.' })
  @IsOptional()
  @IsDateString()
  availabilityEnd?: string | null;

  @ApiPropertyOptional({ description: 'UTC. Null removes it.' })
  @IsOptional()
  @IsDateString()
  enrollmentDeadline?: string | null;
}
