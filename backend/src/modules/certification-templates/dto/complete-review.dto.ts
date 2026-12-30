import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';

/** §8 — a human review of a published version: whether it still matches the exam, and the next review date. */
export class CompleteReviewDto {
  @ApiProperty({ description: 'Whether this review found that a change to the template is needed.' })
  @IsBoolean()
  changeRequired!: boolean;

  @ApiProperty({ description: 'The next review date this review sets.' })
  @IsISO8601()
  nextReviewOn!: string;

  @ApiPropertyOptional({ description: 'Review notes and supporting references.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string;
}
