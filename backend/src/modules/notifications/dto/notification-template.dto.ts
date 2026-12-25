import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationChannel } from '@prisma/client';
import { IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateNotificationTemplateDto {
  @ApiProperty({ description: 'e.g. "examination.completed", "corporate.employee.invited".' })
  @IsString()
  @MaxLength(150)
  eventType!: string;

  @ApiProperty({ enum: NotificationChannel })
  @IsEnum(NotificationChannel)
  channel!: NotificationChannel;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  language?: string;
}

export class CreateNotificationTemplateVersionDto {
  @ApiPropertyOptional({ description: 'Required for the email channel; ignored for in_app/sms.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  subjectTemplate?: string;

  @ApiProperty({
    description:
      'Body template. Only {{identifier}} placeholders are substituted (brief §6 — prevent template injection); unknown placeholders are left literal.',
  })
  @IsString()
  @MaxLength(8000)
  bodyTemplate!: string;

  @ApiPropertyOptional({ description: 'Documents the variable names this template expects.' })
  @IsOptional()
  @IsObject()
  variables?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeSummary?: string;
}
