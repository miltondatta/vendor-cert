import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

/** Milestone 07 §14/§16 `POST /questions/check-duplicates`. */
export class CheckDuplicatesDto {
  @ApiProperty()
  @IsString()
  bankId!: string;

  @ApiProperty({ enum: QuestionType })
  @IsEnum(QuestionType)
  type!: QuestionType;

  @ApiProperty()
  @IsString()
  @MaxLength(8000)
  text!: string;

  @ApiPropertyOptional({
    description:
      'Excludes this question from its own duplicate results (checking an existing question against the rest of its bank).',
  })
  @IsOptional()
  @IsString()
  excludeQuestionId?: string;
}
