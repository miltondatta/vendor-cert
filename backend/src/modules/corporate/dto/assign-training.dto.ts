import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TrainingAssignmentType } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsString } from 'class-validator';

/** Brief §12. Exactly one of `examinationId`/`certificationId` must be given, matching `assignmentType`. */
export class AssignTrainingDto {
  @ApiProperty()
  @IsString()
  employeeId!: string;

  @ApiProperty({ enum: TrainingAssignmentType })
  @IsEnum(TrainingAssignmentType)
  assignmentType!: TrainingAssignmentType;

  @ApiPropertyOptional({ description: 'Required when assignmentType="examination".' })
  @IsOptional()
  @IsString()
  examinationId?: string;

  @ApiPropertyOptional({ description: 'Required when assignmentType="certification_prep".' })
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  campaignId?: string;

  @ApiPropertyOptional({
    description:
      "A corporate entitlement allocation to consume one credit from (required for an examination assignment paid for via a purchased credit pool, rather than the Academy's own subscription-level access).",
  })
  @IsOptional()
  @IsString()
  entitlementAllocationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}
