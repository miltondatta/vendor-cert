import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Approve / reject / request-information — `reason` is required by the service for reject (a decision needs a reason), optional for approve/request-info (brief §8: "Record review notes"). */
export class ApplicationDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}
