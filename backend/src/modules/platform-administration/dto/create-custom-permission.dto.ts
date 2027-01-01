import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Milestone 03 §3/§5 — a Platform Admin/Super Admin defining a new platform-scope custom permission. */
export class CreateCustomPermissionDto {
  @ApiProperty({ description: 'Display name ("Permission Name" in the brief).' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @ApiProperty({
    description:
      'Unique permission id/code, the exact string a future @RequirePermission(...) would check — e.g. module.action.',
  })
  @IsString()
  @Matches(/^[a-z][a-z0-9_-]*(\.[a-z][a-z0-9_-]*)+$/, {
    message: 'code must look like module.action: lowercase, dot-separated, letters/digits/dash/underscore.',
  })
  code!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ description: 'Associated module, e.g. "User Management", "Exam Template Management".' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  module!: string;

  @ApiPropertyOptional({ description: 'View, Create, Edit, Delete, Approve, Publish, Manage, etc.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  actionType?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
