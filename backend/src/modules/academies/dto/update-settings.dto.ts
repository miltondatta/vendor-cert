import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * The four concrete columns from DATABASE_DESIGN.md §3's `academy_settings`
 * row; `preferences` is the flexible, schema-validated-at-the-DTO-level-only
 * (a plain object, not a fixed shape) home for the brief §11 operational/
 * security/branding items that table has no dedicated column for — see
 * `AcademySettings`'s doc comment in schema.prisma.
 */
export class UpdateSettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  dateFormat?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  landingPage?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  notifyAdmins?: boolean;

  @ApiPropertyOptional({
    description:
      'Flexible operational/security/branding preferences not covered by a dedicated column (e.g. defaultExamLanguage, candidateRegistrationMode, brandColor).',
  })
  @IsOptional()
  @IsObject()
  preferences?: Record<string, unknown>;
}
