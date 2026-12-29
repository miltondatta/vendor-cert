import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateFieldOrigin, TemplateFieldVerification } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Task 2.7/2.8 — `POST …/:vid/field-decisions` (`certification.template.verify`,
 * reviewer-only, only while `in_review`). "A reviewer does not correct
 * values" (security doc §3) — `origin` may only move to `official_source`,
 * confirming what the author already entered against the source; the
 * reviewer never supplies a replacement value here.
 */
export class FieldDecisionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  fieldPath!: string;

  @ApiProperty({ enum: TemplateFieldVerification })
  @IsEnum(TemplateFieldVerification)
  verification!: TemplateFieldVerification;

  @ApiPropertyOptional({ enum: TemplateFieldOrigin })
  @IsOptional()
  @IsEnum(TemplateFieldOrigin)
  origin?: TemplateFieldOrigin;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}
