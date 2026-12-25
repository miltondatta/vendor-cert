import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

/** Brief §4 "Corporate registration or administrative creation" — admin-initiated, mirroring `RegisterAcademyDto`'s own precedent (no self-service applicant portal exists for either tenant kind). */
export class RegisterCorporateDto {
  @ApiProperty({
    description: "Unique Corporate code (brief §4) — independent of the row's own id.",
  })
  @IsString()
  @MaxLength(50)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  legalName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  region?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  industryId?: string;

  @ApiPropertyOptional({ description: 'Free-form organization-size bucket, e.g. "51-200".' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  organizationSize?: string;

  @ApiPropertyOptional({
    description:
      'The id of an existing User to set as primary administrator and bootstrap as Corporate Owner on approval, if known.',
  })
  @IsOptional()
  @IsString()
  primaryAdminUserId?: string;
}
