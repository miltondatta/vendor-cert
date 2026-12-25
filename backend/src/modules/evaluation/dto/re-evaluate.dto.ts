import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/** Brief §4.7 — "record who initiated any re-evaluation and why." */
export class ReEvaluateDto {
  @ApiProperty({ description: 'Why this result is being re-evaluated.' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
