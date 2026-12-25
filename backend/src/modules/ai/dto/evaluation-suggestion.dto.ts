import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator';
import { CriterionMarkEntryDto } from '../../evaluation/dto/submit-criterion-marks.dto';

export class CreateEvaluationSuggestionDto {
  @ApiProperty()
  @IsString()
  resultQuestionId!: string;
}

/**
 * Brief §9.4 — default policy: AI suggests, a human evaluator
 * accepts/modifies/rejects. "accept" commits the AI's own suggested marks
 * unchanged; "modify" requires the caller's own `marks` (never partially
 * merged with the AI's); "reject" commits nothing. Either accept or modify
 * calls the **existing, unmodified** `ManualEvaluationService.submitMarks`
 * on the evaluator's behalf — never a parallel write path (brief §9.4
 * "final marks committed through the existing evaluation service").
 */
export class DecideEvaluationSuggestionDto {
  @ApiProperty({ enum: ['accept', 'modify', 'reject'] })
  @IsIn(['accept', 'modify', 'reject'])
  decision!: 'accept' | 'modify' | 'reject';

  @ApiPropertyOptional({
    type: [CriterionMarkEntryDto],
    description: 'Required when decision = "modify".',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CriterionMarkEntryDto)
  marks?: CriterionMarkEntryDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  feedback?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reviewNote?: string;
}
