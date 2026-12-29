import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** A reason for reject / request-changes / suspend / return. Required by the service where the decision needs one; optional here so one DTO fits every action. */
export class WorkflowActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
