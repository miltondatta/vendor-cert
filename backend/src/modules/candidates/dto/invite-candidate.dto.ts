import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Brief §7: "Academy inviting a Candidate." Mirrors
 * `academies/dto/invite-member.dto.ts` exactly, minus `roleId` — a
 * Candidate-kind `academy_members` row never carries an academy-scope
 * role grant (brief: a Candidate's relationship to an Academy is a
 * roster fact, not a permission grant).
 */
export class InviteCandidateDto {
  @ApiPropertyOptional({ description: 'Required when the candidate has no existing account yet.' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({
    description:
      'An existing candidate users.id — use instead of email when the candidate already has an account.',
  })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
