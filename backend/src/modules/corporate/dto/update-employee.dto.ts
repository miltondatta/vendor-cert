import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateEmployeeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  employeeCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reportsToEmployeeId?: string | null;
}

export class TransferDepartmentDto {
  @ApiPropertyOptional({ description: 'The destination department id, or null to unassign.' })
  @IsOptional()
  @IsString()
  departmentId?: string | null;
}
