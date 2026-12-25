import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ExaminationDifficulty, PassingThresholdType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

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
  totalQuestions!: number;

  @ApiProperty({ description: 'Target total marks for this blueprint.' })
  @IsNumber()
  @Min(0)
  totalMarks!: number;

  @ApiProperty()
  @IsInt()
  @Min(1)
  totalDurationMinutes!: number;

  @ApiProperty({ description: 'Pass mark (in the units passingThresholdType declares).' })
  @IsNumber()
  @Min(0)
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
    description:
      'Metadata only, prepared for Milestone 09 — actual attempt enforcement is not implemented here.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(99)
  maxAttempts?: number;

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
}
