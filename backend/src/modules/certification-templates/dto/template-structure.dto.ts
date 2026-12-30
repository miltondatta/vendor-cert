import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OptionalInt, OptionalNumber, OptionalText } from './nullable.decorators';

/** One level below an objective. */
export class TemplateSubTopicInputDto {
  @OptionalText(100)
  code?: string | null;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title!: string;

  @OptionalText(2000)
  description?: string | null;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(10_000)
  order!: number;
}

/** Task 2.4 — an objective (`template_topics` in the design doc) with its sub-objectives. */
export class TemplateTopicInputDto extends TemplateSubTopicInputDto {
  @ApiPropertyOptional({ type: [TemplateSubTopicInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TemplateSubTopicInputDto)
  children?: TemplateSubTopicInputDto[];
}

/** Task 2.4 — a domain and its weight, exact or as a range. */
export class TemplateDomainInputDto {
  @ApiProperty({
    description: 'Stable across versions of the same template, so questions keep their mapping.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  domainKey!: string;

  @OptionalText(100)
  code?: string | null;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @OptionalText(2000)
  description?: string | null;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(10_000)
  order!: number;

  @OptionalNumber(100)
  weightPct?: number | null;

  @OptionalNumber(100)
  weightMinPct?: number | null;

  @OptionalNumber(100)
  weightMaxPct?: number | null;

  @OptionalInt()
  officialQuestionCount?: number | null;

  @OptionalInt()
  suggestedMockCount?: number | null;

  @ApiPropertyOptional({ type: [TemplateTopicInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => TemplateTopicInputDto)
  topics?: TemplateTopicInputDto[];
}

/** Task 2.5 — an examination section. */
export class TemplateSectionInputDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name!: string;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(10_000)
  order!: number;

  @OptionalInt()
  durationMinutes?: number | null;

  @OptionalInt()
  questionCount?: number | null;
}
