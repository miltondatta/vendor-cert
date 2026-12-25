import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

/**
 * Brief §8: "Add an existing global user to an Academy" — exactly one of
 * `userId`/`email` must identify a user who already has a `users` row;
 * if neither resolves to one, `MembershipService.add` rejects with a
 * message pointing at the invitations endpoint instead (brief: "an
 * existing user must be linked ... using the existing global identity").
 */
export class AddMemberDto {
  @ApiPropertyOptional()
  @ValidateIf((o: AddMemberDto) => !o.email)
  @IsString()
  userId?: string;

  @ApiPropertyOptional()
  @ValidateIf((o: AddMemberDto) => !o.userId)
  @IsEmail()
  email?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @ApiPropertyOptional({ description: 'An academy-scope Role id to assign immediately.' })
  @IsOptional()
  @IsString()
  roleId?: string;
}
