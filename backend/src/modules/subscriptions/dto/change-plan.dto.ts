import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** Shared by upgrade and downgrade — the direction is a business judgement call on the caller's side, not a structural one here; both simply repoint the subscription at a new plan/version. */
export class ChangePlanDto {
  @ApiProperty()
  @IsString()
  planId!: string;

  @ApiPropertyOptional({ description: "Defaults to the target plan's current version." })
  @IsOptional()
  @IsString()
  planVersionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
