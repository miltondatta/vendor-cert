import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Milestone 06 §10 — an Academy's own offering metadata about an existing
 * platform certification (never a claim of official accreditation,
 * authorization or partnership — brief's own explicit instruction; this
 * DTO has no "accredited"/"authorized"/"partner" field at all, by design).
 * Used for both associate (create) and the later metadata-update call.
 */
export class OfferingMetadataDto {
  @ApiPropertyOptional({
    description: "The Academy's own description of its preparation offering.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  offeringDescription?: string;

  @ApiPropertyOptional({ description: 'Preparation format, e.g. "self-paced", "instructor-led".' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  format?: string;

  @ApiPropertyOptional({ description: 'Delivery language.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  language?: string;

  @ApiPropertyOptional({
    description: 'Training availability, e.g. "rolling enrollment", "quarterly cohorts".',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  availability?: string;

  @ApiPropertyOptional({ description: "The Academy's own reference URL for this offering." })
  @IsOptional()
  @IsUrl()
  referenceUrl?: string;

  @ApiPropertyOptional({
    description: 'Internal, Academy-private notes — never shown outside the owning Academy.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  internalNotes?: string;
}
