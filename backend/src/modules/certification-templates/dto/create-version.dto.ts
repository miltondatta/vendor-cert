import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class CreateVersionDto {
  @ApiPropertyOptional({ description: 'The version to copy. The latest one when left out.' })
  @IsOptional()
  @IsString()
  fromVersionId?: string;
}
