import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Brief §8: "Invite a new user through the configured identity provider."
 * No real Keycloak admin API call is made here — same documented gap as
 * Milestones 03/04 (no admin credentials/provisioned realm in this
 * environment); this creates a local "pending" identity
 * (`UsersService.createPendingUser`, reused) that links up for real on the
 * invitee's own first sign-in (`UsersService.syncFromVerifiedIdentity`).
 */
export class InviteMemberDto {
  @ApiProperty()
  @IsEmail()
  email!: string;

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
  title?: string;

  @ApiPropertyOptional({ description: 'An academy-scope Role id to assign immediately.' })
  @IsOptional()
  @IsString()
  roleId?: string;
}
