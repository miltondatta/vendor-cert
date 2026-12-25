import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class CreateQualityReviewDto {
  @ApiProperty()
  @IsString()
  questionId!: string;

  @ApiProperty({ description: "Usually the question's current (draft) version." })
  @IsString()
  questionVersionId!: string;
}
