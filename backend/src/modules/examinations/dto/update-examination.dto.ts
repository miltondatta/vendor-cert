import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateExaminationDto } from './create-examination.dto';

/**
 * `certificationId` stays excluded from updates — identity-defining, same
 * precedent as `bankId`/`type` on Milestone 07's `UpdateQuestionDto`.
 */
export class UpdateExaminationDto extends PartialType(
  OmitType(CreateExaminationDto, ['certificationId']),
) {}
