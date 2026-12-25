import { ApiProperty } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';

/**
 * Brief §13. `response`'s shape is intentionally opaque here (a
 * discriminated union across 9 question types, same reasoning
 * `question-content.validator.ts` gave for not using nine DTO
 * subclasses) — stored as-is in `CandidateResponse.response` jsonb,
 * never interpreted or graded this milestone.
 */
export class SaveAnswerDto {
  @ApiProperty({
    type: Object,
    description:
      "The candidate's answer payload for this question, shape depends on question type.",
  })
  @IsDefined()
  response!: unknown;
}
