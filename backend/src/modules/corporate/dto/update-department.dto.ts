import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDepartmentDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description:
      'An existing department in this same Corporate account, or null to move this department to the root.',
  })
  @IsOptional()
  @IsString()
  parentDepartmentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  managerId?: string | null;
}
