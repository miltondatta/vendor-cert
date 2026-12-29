import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

/** Brief §11 filters: actor, action, target entity/id, academy, date range, correlation id. */
export class AuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  actorUserId?: string;

  @ApiPropertyOptional({ description: 'Exact action string, e.g. "academy.suspend".' })
  @IsOptional()
  @IsString()
  action?: string;

  @ApiPropertyOptional({ description: 'First part of the action: "user" finds "user.suspend".' })
  @IsOptional()
  @Matches(/^[a-z_]{1,50}$/)
  area?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  academyId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  corporateId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  correlationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  dateTo?: string;
}
