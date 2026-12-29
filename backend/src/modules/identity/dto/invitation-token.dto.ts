import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

export class InvitationTokenDto {
  @ApiProperty({ description: 'The token from the invitation email.' })
  @Matches(/^[\w-]{43}$/, { message: 'This link is not valid.' })
  token!: string;
}
