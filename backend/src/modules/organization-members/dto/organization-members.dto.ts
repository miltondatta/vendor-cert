import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';
import {
  INVITATION_STATUSES,
  type InvitationState,
  MEMBER_STATUSES,
  type MemberStatus,
} from '../membership-records';

const Trim = (): PropertyDecorator =>
  Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value));

export class ListMembersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of a name, email address or title.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  roleId?: string;

  @ApiPropertyOptional({
    enum: MEMBER_STATUSES,
    description: 'Without it: everyone who belongs now, whether active, suspended or deactivated.',
  })
  @IsOptional()
  @IsIn(MEMBER_STATUSES)
  status?: MemberStatus;
}

export class ListInvitationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: INVITATION_STATUSES })
  @IsOptional()
  @IsIn(INVITATION_STATUSES)
  status?: InvitationState;
}

export class MemberLookupDto {
  @ApiProperty({ description: 'The complete address. Partial matches are not offered.' })
  @Trim()
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class AddMemberByEmailDto extends MemberLookupDto {
  @ApiProperty({ description: 'Role in this organization, given once the person accepts.' })
  @IsString()
  @IsNotEmpty()
  roleId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(150)
  title?: string;
}

export class InvitePersonDto extends AddMemberByEmailDto {
  @ApiPropertyOptional({ description: 'Used only if the address has no VCS account yet.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  firstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  lastName?: string;
}

export class ReasonDto {
  @ApiProperty({ minLength: 5, maxLength: 1000 })
  @Trim()
  @IsString()
  @Length(5, 1000)
  reason!: string;
}

export class OptionalReasonDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class ChangeRoleDto extends OptionalReasonDto {
  @ApiProperty({ description: 'Replaces every role the person holds in this organization.' })
  @IsString()
  @IsNotEmpty()
  roleId!: string;
}

export class StartTransferDto extends OptionalReasonDto {
  @ApiProperty({ description: 'User id of the active member who is asked to become Owner.' })
  @IsString()
  @IsNotEmpty()
  newOwnerUserId!: string;
}
