import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsString, IsUrl } from 'class-validator';

export class CreateWebhookSubscriptionDto {
  @ApiProperty({ description: 'The HTTPS/HTTP endpoint to deliver events to.' })
  @IsUrl({ require_tld: false, require_protocol: true })
  url!: string;

  @ApiProperty({
    type: [String],
    description: 'Event type prefixes/exact names to subscribe to, e.g. "academy.approved".',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  eventTypes!: string[];
}
