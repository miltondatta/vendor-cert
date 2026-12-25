import { ApiProperty } from '@nestjs/swagger';
import { NotificationChannel } from '@prisma/client';
import { IsBoolean, IsEnum, IsString, MaxLength } from 'class-validator';

export class SetNotificationPreferenceDto {
  @ApiProperty({ description: 'e.g. "examination", "financial", "ai", "corporate".' })
  @IsString()
  @MaxLength(100)
  eventCategory!: string;

  @ApiProperty({ enum: NotificationChannel })
  @IsEnum(NotificationChannel)
  channel!: NotificationChannel;

  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}
