import { ApiPropertyOptional } from '@nestjs/swagger';
import { SourceAiMode, SourceCollectionMode } from '@prisma/client';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Phase 1 Task 1.3 — `authorityId` is never accepted here: the controller's
 * `:authorityId` path parameter decides which authority's single policy
 * row is created or updated (`@@unique` on `authorityId`), so there is no
 * way to point this DTO at a different authority than the URL names.
 */
export class UpdateAuthoritySourcePolicyDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  webDomain?: string;

  @ApiPropertyOptional({ enum: SourceCollectionMode })
  @IsOptional()
  @IsEnum(SourceCollectionMode)
  collectionMode?: SourceCollectionMode;

  @ApiPropertyOptional({ enum: SourceAiMode })
  @IsOptional()
  @IsEnum(SourceAiMode)
  aiExtractionMode?: SourceAiMode;

  @ApiPropertyOptional({ enum: SourceAiMode })
  @IsOptional()
  @IsEnum(SourceAiMode)
  aiQuestionGenMode?: SourceAiMode;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  monitoringAllowed?: boolean;

  @ApiPropertyOptional({
    description: 'What was granted, by whom and when — the written record Task 1.3 requires.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  permissionReference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  licenceNote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  termsLink?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  termsCheckedOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  nextCheckDue?: string;
}
