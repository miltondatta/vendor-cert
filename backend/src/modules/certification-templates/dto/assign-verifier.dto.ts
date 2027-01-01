import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** Milestone 01 §5 — who a template is assigned to for verification. */
export class AssignVerifierDto {
  @ApiProperty({ description: 'The user to assign as this template’s Template Reviewer.' })
  @IsString()
  @IsNotEmpty()
  userId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
