import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class AssignRoleDto {
  @ApiProperty({ description: "id of a Role row matching this endpoint's scope" })
  @IsString()
  @IsNotEmpty()
  roleId!: string;
}
