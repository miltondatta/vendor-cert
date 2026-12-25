import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

/** Brief §4.3 item 5 — one entry per criterion on the rubric; the service validates `awardedMarks <= criterion.maxMarks`. */
export class CriterionMarkEntryDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  criterionId!: string;

  @ApiProperty()
  @IsNumber()
  @Min(0)
  awardedMarks!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  comment?: string;
}

export class SubmitCriterionMarksDto {
  @ApiProperty({ type: [CriterionMarkEntryDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CriterionMarkEntryDto)
  marks!: CriterionMarkEntryDto[];

  @ApiPropertyOptional({
    description: 'Overall feedback shown to the candidate for this question.',
  })
  @IsOptional()
  @IsString()
  feedback?: string;
}
