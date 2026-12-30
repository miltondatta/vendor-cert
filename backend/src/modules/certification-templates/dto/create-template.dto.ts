import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Phase 2 Task 2.2 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md` §3.2:
 * `POST /platform-admin/certification-templates` (a flat base path, not
 * nested under an exam) creates an official template and its first draft
 * version. `certificationExamId` is the one thing a caller must name — it
 * says which exam this template is for; `kind` (`official`, the only kind
 * this endpoint ever writes), `academyId`, `certificationId` and
 * `authorityId` are never accepted: the service derives the last two from
 * the exam, and the migration's trigger guards against drift, the same
 * "never invented beyond what is entered" convention `CreateCertificationExamDto`
 * already uses.
 */
export class CreateTemplateDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title!: string;

  @ApiPropertyOptional({ description: 'A short code, unique among official templates.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  code?: string;

  @ApiProperty({ description: 'The certification exam this official template is for.' })
  @IsString()
  certificationExamId!: string;
}
