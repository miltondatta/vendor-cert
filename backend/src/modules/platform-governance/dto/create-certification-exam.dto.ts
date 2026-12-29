import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

/**
 * Phase 1 Task 1.2 — `certificationId`, `ownerType`, `academyId` and
 * `authorityId` are never accepted here: the service derives them from the
 * parent certification (`CertificationExamsService.create`), and the
 * database trigger guards against drift — mirrors `CreateCertificationDto`'s
 * own "never invented beyond what is entered" convention.
 */
export class CreateCertificationExamDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional({
    description: 'Exam code, e.g. "200-301". Unique among a platform authority\'s own exams.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  code?: string;

  @ApiPropertyOptional({ description: 'For example "Core 1".' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  variantLabel?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  availableFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  retiresOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl()
  officialExamUrl?: string;
}
