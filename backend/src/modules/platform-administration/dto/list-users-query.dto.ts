import { ApiPropertyOptional } from '@nestjs/swagger';
import { RegistrationType, UserStatus } from '@prisma/client';
import { IsEnum, IsIn, IsISO8601, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export const DIRECTORY_STATUSES = [...Object.values(UserStatus), 'deleted'] as const;
export const MEMBERSHIP_FILTERS = ['academy', 'corporate', 'none'] as const;
export const DIRECTORY_SORTS = ['name', 'createdAt', 'lastActivityAt', 'lastLoginAt'] as const;

/** Brief §6 "Search and filtering": name/email/id (free-text `q`), status, registration date range, academy/corporate membership, platform role. */
export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches name, email or user id (case-insensitive).' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional({
    enum: DIRECTORY_STATUSES,
    description: 'Deleted accounts are listed only when asked for with `deleted`.',
  })
  @IsOptional()
  @IsIn(DIRECTORY_STATUSES)
  status?: (typeof DIRECTORY_STATUSES)[number];

  @ApiPropertyOptional({ enum: RegistrationType })
  @IsOptional()
  @IsEnum(RegistrationType)
  registrationType?: RegistrationType;

  @ApiPropertyOptional({ enum: MEMBERSHIP_FILTERS })
  @IsOptional()
  @IsIn(MEMBERSHIP_FILTERS)
  membership?: (typeof MEMBERSHIP_FILTERS)[number];

  @ApiPropertyOptional({ enum: DIRECTORY_SORTS, default: 'createdAt' })
  @IsOptional()
  @IsIn(DIRECTORY_SORTS)
  sort?: (typeof DIRECTORY_SORTS)[number];

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  academyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  corporateId?: string;

  @ApiPropertyOptional({ description: 'Platform role name, e.g. "Super Admin".' })
  @IsOptional()
  @IsString()
  platformRole?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  registeredFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  registeredTo?: string;
}
