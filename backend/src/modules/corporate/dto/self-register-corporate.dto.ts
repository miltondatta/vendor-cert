import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * The self-service counterpart to `RegisterCorporateDto` (brief §1.2/§6):
 * the same account fields, deliberately with no `primaryAdminUserId` field
 * at all — the caller always becomes the primary administrator, set
 * server-side in `CorporateWorkspaceService.applySelfService` from the
 * authenticated user, never readable from the request body. See
 * `docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` §14.2.
 */
export class SelfRegisterCorporateDto {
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
}
