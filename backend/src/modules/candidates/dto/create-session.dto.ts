import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Brief §11: "Use idempotency protection to prevent duplicate session creation caused by repeated requests." */
export class CreateSessionDto {
  @ApiPropertyOptional({
    description:
      'Client-generated key; a repeated call with the same key returns the original session instead of creating a second one.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  idempotencyKey?: string;
}
