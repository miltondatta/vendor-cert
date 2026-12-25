import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateDepartmentDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ description: 'An existing department in this same Corporate account.' })
  @IsOptional()
  @IsString()
  parentDepartmentId?: string;

  @ApiPropertyOptional({ description: "A User id to set as this department's manager." })
  @IsOptional()
  @IsString()
  managerId?: string;
}
