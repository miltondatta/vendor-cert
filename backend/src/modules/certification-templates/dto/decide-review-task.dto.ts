import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Phase 5B §9 — a reviewer's triage of a source review task. The action itself is the route; this only carries the note. */
export class DecideReviewTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

/** Phase 5B §10 — associating a review task with an Academy report it corroborates. Never the other way around: this never changes the report. */
export class LinkReviewTaskDto {
  @IsString()
  changeReportId!: string;
}
