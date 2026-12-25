import { ApiPropertyOptional } from '@nestjs/swagger';
import { UserStatus } from '@prisma/client';
import { IsEnum, IsISO8601, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

/** Brief §6 "Search and filtering": name/email/id (free-text `q`), status, registration date range, academy/corporate membership, platform role. */
export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Matches name, email or user id (case-insensitive).' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ enum: UserStatus })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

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
