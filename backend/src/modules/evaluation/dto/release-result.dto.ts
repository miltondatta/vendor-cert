import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** Brief §4.8 — release/withhold/approve all carry an optional reason for the append-only `ResultReleaseEvent` trail. */
export class ReleaseResultDto {
  @ApiPropertyOptional({ description: 'Optional note recorded on the release event.' })
  @IsOptional()
  @IsString()
  reason?: string;
}
