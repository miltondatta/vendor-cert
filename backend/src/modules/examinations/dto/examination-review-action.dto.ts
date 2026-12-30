import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional } from 'class-validator';
import { ReviewActionDto } from '../../questions/dto/review-action.dto';

export class ExaminationReviewActionDto extends ReviewActionDto {
  @ApiPropertyOptional({
    description:
      'The `updatedAt` of the version that was reviewed. If it was changed since, the decision is refused with 409.',
  })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;
}
