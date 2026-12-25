import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CreateQuestionDto } from './create-question.dto';

/**
 * `bankId`/`type` are excluded — moving a question between banks (and
 * therefore possibly between ownership domains) or changing its type
 * after creation is not requested by the brief and would invalidate any
 * already-normalized `QuestionOption` rows; neither is supported here.
 */
export class UpdateQuestionDto extends PartialType(
  OmitType(CreateQuestionDto, ['bankId', 'type'] as const),
) {
  @ApiPropertyOptional({
    description: 'Why this edit was made — preserved on the new version it creates (brief §10.8).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  revisionReason?: string;
}
