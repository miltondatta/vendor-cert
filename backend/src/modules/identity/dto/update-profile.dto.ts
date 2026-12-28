import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, IsUrl, Length, Matches, MaxLength, ValidateIf } from 'class-validator';

const trim = Transform(({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value,
);
const present = ValidateIf((_, value) => value !== undefined);
const orCleared = ValidateIf((_, value) => value !== undefined && value !== null);
/** Keycloak's own rule for person names, checked here so a name it would refuse is never saved. */
export const PERSON_NAME = /^[^<>&"\v$%!#?§;*~/\\|^=[\]{}()\p{Cc}]+$/u;
const nameMessage = 'This name contains characters that are not allowed.';

/**
 * The profile fields a person may edit, and the only ones an administrator
 * may edit for them. Email, status, roles, registration type and the
 * Keycloak subject are refused as unknown properties: each has its own
 * controlled path.
 */
export class UpdateProfileDto {
  @ApiPropertyOptional()
  @present
  @trim
  @IsString()
  @Length(1, 100)
  @Matches(PERSON_NAME, { message: nameMessage })
  firstName?: string;

  @ApiPropertyOptional()
  @present
  @trim
  @IsString()
  @Length(1, 100)
  @Matches(PERSON_NAME, { message: nameMessage })
  lastName?: string;

  @ApiPropertyOptional({ nullable: true, description: 'null clears it.' })
  @orCleared
  @trim
  @IsString()
  @Length(1, 150)
  displayName?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'null clears it.' })
  @orCleared
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2000)
  profileImageUrl?: string | null;
}
