import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

/** Brief §1.2/§6 — the caller's own signup choice. Never an authorization input: see `UsersService.setRegistrationType`. */
export class RegistrationIntentDto {
  @ApiProperty({ enum: ['candidate', 'company_academy'] })
  @IsIn(['candidate', 'company_academy'])
  type!: 'candidate' | 'company_academy';
}
