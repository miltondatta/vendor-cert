import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationAuthorityType } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/** Milestone 06 §5. `code` is the one required, stable identifier (e.g. "PMI", "CISCO"); every other field is optional business information, per the brief's own "do not make optional information mandatory" convention already used throughout this schema. */
export class CreateAuthorityDto {
  @ApiProperty({ description: 'Short, stable, unique code (e.g. "PMI", "CISCO", "AWS").' })
  @IsString()
  @MaxLength(50)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  shortName?: string;

  @ApiPropertyOptional({ enum: CertificationAuthorityType })
  @IsOptional()
  @IsEnum(CertificationAuthorityType)
  type?: CertificationAuthorityType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  officialWebsite?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  logoUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactPhone?: string;
}
