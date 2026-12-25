import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PlanAudience } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePlanDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({ enum: PlanAudience })
  @IsEnum(PlanAudience)
  audience!: PlanAudience;
}
