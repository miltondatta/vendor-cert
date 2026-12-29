import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { OrganizationApplicationStatus, OrganizationKind } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';
import { DOCUMENT_CATEGORIES, type DocumentCategory } from '../application-policy';

/** Trims; an emptied field arrives as '' and is stored as null. */
const Trim = () =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

/** `IsOptional` lets only null and undefined through, but a form sends '' for an empty field. */
const EmptyToNull = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  );

export class CreateApplicationDto {
  @ApiProperty({ enum: OrganizationKind })
  @IsEnum(OrganizationKind)
  kind!: OrganizationKind;

  @ApiProperty()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  organizationName!: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Corporate only: a short code, unique on the platform.',
  })
  @EmptyToNull()
  @IsOptional()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]{1,49}$/, {
    message: 'organizationCode may contain letters, digits, "-" and "_", 2 to 50 characters',
  })
  organizationCode?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  academyType?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  organizationSize?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  contactName?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  contactPhone?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  region?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(300)
  website?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  businessRegistrationRef?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  taxIdRef?: string | null;

  @ApiPropertyOptional({ type: String })
  @EmptyToNull()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  registrationNotes?: string | null;
}

/** The kind is chosen once. There is no status here, so an applicant cannot send one. */
export class UpdateApplicationDto extends PartialType(
  OmitType(CreateApplicationDto, ['kind'] as const),
) {}

/** Entered by platform staff for someone who already has a VCS account. */
export class RegisterForApplicantDto extends CreateApplicationDto {
  @ApiProperty({ description: 'The account that will own the organization.' })
  @IsString()
  @IsNotEmpty()
  applicantUserId!: string;
}

export class SubmitApplicationDto {
  @ApiPropertyOptional({ description: 'Answer to the reviewer, kept with this submission.' })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}

export class UploadDocumentDto {
  @ApiProperty({ enum: Object.keys(DOCUMENT_CATEGORIES) })
  @IsIn(Object.keys(DOCUMENT_CATEGORIES))
  category!: DocumentCategory;

  @ApiPropertyOptional({ description: 'The document this file replaces. The old one is kept.' })
  @IsOptional()
  @IsString()
  replacesDocumentId?: string;
}

export const APPLICATION_SORTS = [
  'submittedAt',
  'updatedAt',
  'organizationName',
  'status',
] as const;

export class ListApplicationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Organization, reference, applicant name or email.' })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: OrganizationKind })
  @IsOptional()
  @IsEnum(OrganizationKind)
  kind?: OrganizationKind;

  @ApiPropertyOptional({ enum: OrganizationApplicationStatus })
  @IsOptional()
  @IsEnum(OrganizationApplicationStatus)
  status?: OrganizationApplicationStatus;

  @ApiPropertyOptional({ description: 'First submission date, YYYY-MM-DD (UTC).' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString()
  submittedFrom?: string;

  @ApiPropertyOptional({ description: 'Last submission date, YYYY-MM-DD (UTC), included.' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString()
  submittedTo?: string;

  @ApiPropertyOptional({ enum: APPLICATION_SORTS, default: 'submittedAt' })
  @IsOptional()
  @IsIn(APPLICATION_SORTS)
  sort?: (typeof APPLICATION_SORTS)[number] = 'submittedAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc' = 'desc';
}

/** `version` is the submission the reviewer is looking at; a decision about an older one is refused. */
export class ReviewVersionDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class ExplainedDecisionDto extends ReviewVersionDto {
  @ApiProperty({ description: 'Shown to the applicant.' })
  @Trim()
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;
}

export class InternalNoteDto {
  @ApiProperty({ description: 'For reviewers only. Never shown to the applicant.' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;
}

export class ReviewDocumentDto {
  @ApiProperty({ enum: ['verified', 'needs_replacement'] })
  @IsIn(['verified', 'needs_replacement'])
  status!: 'verified' | 'needs_replacement';

  @ApiPropertyOptional({
    description: 'Shown to the applicant. Required when a replacement is needed.',
  })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
