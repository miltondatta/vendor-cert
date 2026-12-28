import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AssignRoleDto {
  @ApiProperty({ description: "id of a Role row matching this endpoint's scope" })
  @IsString()
  @IsNotEmpty()
  roleId!: string;
}

/** Platform roles only: the reason is kept in the role history. */
export class RoleChangeReasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class AssignPlatformRoleDto extends RoleChangeReasonDto {
  @ApiProperty({ description: 'id of a platform role' })
  @IsString()
  @IsNotEmpty()
  roleId!: string;
}
