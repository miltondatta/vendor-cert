import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

/** All that may change once an examination is published. Any other field is refused. */
export class ChangeDatesDto {
  @ApiPropertyOptional({ description: 'UTC. Null removes the end date.' })
  @IsOptional()
  @IsDateString()
  availabilityEnd?: string | null;

  @ApiPropertyOptional({ description: 'UTC. Null removes the deadline.' })
  @IsOptional()
  @IsDateString()
  enrollmentDeadline?: string | null;

  @ApiPropertyOptional({ description: 'Kept in the audit log.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;

  @ApiPropertyOptional({ description: 'The `updatedAt` of the published version on screen.' })
  @IsOptional()
  @IsDateString()
  expectedUpdatedAt?: string;
}
