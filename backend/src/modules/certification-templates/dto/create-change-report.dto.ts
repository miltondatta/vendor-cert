import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateChangeReportCategory } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

/** §9 — an Academy reports a suspected change in an official template. */
export class CreateChangeReportDto {
  @ApiProperty()
  @IsString()
  templateVersionId!: string;

  @ApiProperty({ enum: TemplateChangeReportCategory })
  @IsEnum(TemplateChangeReportCategory)
  category!: TemplateChangeReportCategory;

  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  description!: string;

  @ApiPropertyOptional({ description: 'A reference instead of, or alongside, an uploaded document.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  referenceNote?: string;
}
