import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Only locally-owned profile fields are editable here. `email` and
 * `authProviderId` are deliberately absent — those are synchronized from
 * the identity provider (Milestone 03 §4.2) and editing them here would
 * desync the local record from Keycloak (brief §6: "Do not permit
 * administrators to modify protected identity-provider attributes outside
 * the approved synchronization mechanism").
 */
export class UpdateUserDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  displayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  profileImageUrl?: string;
}
