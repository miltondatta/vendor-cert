import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';

export class ExtendSubscriptionDto {
  @ApiProperty({ description: 'Days to extend the current period by.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  days!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  reason?: string;
}
