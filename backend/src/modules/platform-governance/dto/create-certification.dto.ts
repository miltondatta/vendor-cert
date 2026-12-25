import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Milestone 06 §6/§8 — platform-owned certification catalog entry.
 * `authorityId` is required here (the ownership CHECK constraint enforces
 * it at the database level too); `academyId`/`ownerType` are never
 * accepted from the request body — `CertificationsService` hardcodes
 * `ownerType: 'platform'` and never writes `academyId` for this domain, so
 * there is no way for this DTO to construct an academy-owned row. Fields
 * mirror the brief's §6 attribute list; none are invented beyond it —
 * "do not invent official requirements" (§6) means this DTO only ever
 * stores what a Platform Admin actually enters, never a computed or
 * assumed official value.
 */
export class CreateCertificationDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name!: string;

  @ApiProperty({ description: 'The issuing Certification Authority.' })
  @IsString()
  authorityId!: string;

  @ApiPropertyOptional({
    description: 'Official code, e.g. "PMP", "CCNA" — unique among platform-owned certifications.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({
    description:
      'Free text — different Authorities use different level vocabularies (Foundation/Associate/Professional/Expert, Specialist/Advanced, ...). See GET /certification-levels for illustrative values only.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  level?: string;

  @ApiPropertyOptional({
    description: 'Free-text credential type classification, as entered by the Platform Admin.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  certificationType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  officialUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  officialExamUrl?: string;

  @ApiPropertyOptional({
    description:
      'Free-text validity/renewal information, as published by the Authority (e.g. "Valid for 3 years").',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  validityInfo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  prerequisites?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  skills?: string[];
}
