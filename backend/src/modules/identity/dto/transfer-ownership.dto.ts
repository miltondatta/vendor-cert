import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class TransferOwnershipDto {
  @ApiProperty({ description: 'User id of the active member who becomes Owner' })
  @IsString()
  @IsNotEmpty()
  newOwnerUserId!: string;
}
