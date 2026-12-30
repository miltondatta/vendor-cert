import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';
import { CreateExaminationDto } from './create-examination.dto';

/**
 * `certificationId` stays excluded from updates — identity-defining, same
 * precedent as `bankId`/`type` on Milestone 07's `UpdateQuestionDto`.
 */
export class UpdateExaminationDto extends PartialType(
  OmitType(CreateExaminationDto, ['certificationId', 'blueprint'] as const),
) {
  @ApiPropertyOptional({
    description:
      'The `updatedAt` that was on screen. A later change by someone else is refused with 409.',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;
}
