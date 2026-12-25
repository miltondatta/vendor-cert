import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

/** Brief §6: links an existing global user (by id or email) as a Corporate employee — never creates a new identity. Mirrors `AddMemberDto`. */
export class AddEmployeeDto {
  @ApiPropertyOptional()
  @ValidateIf((o: AddEmployeeDto) => !o.email)
  @IsString()
  userId?: string;

  @ApiPropertyOptional()
  @ValidateIf((o: AddEmployeeDto) => !o.userId)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  employeeCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reportsToEmployeeId?: string;

  @ApiPropertyOptional({ description: 'A corporate-scope Role id to assign immediately.' })
  @IsOptional()
  @IsString()
  roleId?: string;
}
