import { ApiPropertyOptional } from '@nestjs/swagger';
import { SourceAiMode, SourceCollectionMode } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsISO8601, IsOptional, IsString, IsUrl, Matches, MaxLength, Min } from 'class-validator';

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

  @ApiPropertyOptional({
    description:
      'Phase 5B §3/§6 — the exact URL a scheduled monitoring check may fetch. Must be https:// and ' +
      'is never inferred from webDomain: only this literal address is ever contacted.',
  })
  @IsOptional()
  @Matches(/^https:\/\//, { message: 'monitoringSourceUrl must start with https://.' })
  @IsUrl({ require_protocol: true })
  @MaxLength(2000)
  monitoringSourceUrl?: string;

  @ApiPropertyOptional({ description: 'Minimum hours between two scheduled checks of this source.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  monitoringFrequencyHours?: number;

  @ApiPropertyOptional({ description: 'Where this source may be processed, if the authorization restricts it.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  processingRegion?: string;

  @ApiPropertyOptional({
    description:
      'Whether a content fingerprint may be stored to compare against a later check. When false, a ' +
      'check can only confirm the source is reachable — it can never detect a change.',
  })
  @IsOptional()
  @IsBoolean()
  contentStorageAllowed?: boolean;

  @ApiPropertyOptional({ description: 'Past this date, monitoring is disabled regardless of monitoringAllowed.' })
  @IsOptional()
  @IsISO8601()
  policyExpiresOn?: string;
}
