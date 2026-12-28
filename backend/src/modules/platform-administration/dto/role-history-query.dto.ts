import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export const ROLE_EVENTS = ['assigned', 'revoked', 'refused'] as const;

export class RoleHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  role?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional({ enum: ROLE_EVENTS })
  @IsOptional()
  @IsIn(ROLE_EVENTS)
  event?: (typeof ROLE_EVENTS)[number];

  @ApiPropertyOptional({ description: 'Include entries about accounts that no longer exist.' })
  @IsOptional()
  // The raw value: implicit conversion would turn the text "false" into true.
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    [true, 'true'].includes(obj.includeMissing as string | boolean),
  )
  @IsBoolean()
  includeMissing?: boolean;
}
