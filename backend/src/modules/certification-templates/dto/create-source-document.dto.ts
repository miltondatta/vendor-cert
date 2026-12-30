import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BlueprintSourceType } from '@prisma/client';
import { IsEnum, IsISO8601, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Task 2.6 — a source document created for an official template directly,
 * with no discovery request (`discoveryRequestId` stays null; Phase 1
 * already made the column optional for exactly this). `sourceType` is a
 * human assertion at upload time, never auto-set to `official` — the same
 * rule `UploadBlueprintSourceDto` already enforces for discovery uploads.
 */
export class CreateSourceDocumentDto {
  @ApiProperty({ enum: BlueprintSourceType })
  @IsEnum(BlueprintSourceType)
  sourceType!: BlueprintSourceType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  publisher?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  webAddress?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  revisionLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  publishedOn?: string;
}
