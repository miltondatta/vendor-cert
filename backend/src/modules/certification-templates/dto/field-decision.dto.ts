import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Task 2.7/2.8 — `POST …/:vid/field-decisions`. "A reviewer does not correct
 * values" (security doc §3): they confirm, reject, or mark a conflict between
 * sources. Neither the value nor its origin can be changed here.
 */
export class FieldDecisionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(255)
  fieldPath!: string;

  @ApiProperty({ enum: ['verified', 'rejected', 'conflict'] })
  @IsIn(['verified', 'rejected', 'conflict'])
  verification!: 'verified' | 'rejected' | 'conflict';

  @ApiPropertyOptional({ description: 'Required unless the field is verified.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
