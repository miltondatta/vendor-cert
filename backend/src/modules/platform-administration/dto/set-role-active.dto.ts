import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** Milestone 02 §5 — activate or deactivate any role, system or custom. */
export class SetRoleActiveDto {
  @ApiProperty()
  @IsBoolean()
  active!: boolean;
}
