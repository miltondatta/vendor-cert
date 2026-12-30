import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601 } from 'class-validator';

/** §5 — a Platform Administrator sets or reschedules a published version's next review date. */
export class SetReviewDateDto {
  @ApiProperty({ description: 'ISO date this version is next due for review.' })
  @IsISO8601()
  nextReviewOn!: string;
}
