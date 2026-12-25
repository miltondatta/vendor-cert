import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateCampaignDto {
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  objective?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  targetCertificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ type: [String], description: 'Department ids to target initially.' })
  @IsOptional()
  @IsArray()
  @Type(() => String)
  departmentIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Employee ids to assign initially.' })
  @IsOptional()
  @IsArray()
  @Type(() => String)
  employeeIds?: string[];
}
