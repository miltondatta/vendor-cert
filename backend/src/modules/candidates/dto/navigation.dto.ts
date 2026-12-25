import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** Brief §11/§16 — just the candidate's current position, restored on recovery. */
export class NavigationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currentSectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  currentQuestionVersionId?: string;
}
