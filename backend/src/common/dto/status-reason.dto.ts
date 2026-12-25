import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Shared body for every status-changing admin action (user suspend/activate/deactivate/reactivate; academy suspend/terminate/activate; Milestone 05 membership deactivate/reactivate/remove) — `reason` is recorded on the audit event. Moved here from platform-administration's own dto/ in Milestone 05, once a second module needed the identical shape. */
export class StatusReasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
