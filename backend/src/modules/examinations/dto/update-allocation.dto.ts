import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsInt, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * A manual allocation's own mutable fields, or a pool rule's `drawCount` —
 * `ExaminationAllocationsService.updateAllocation` dispatches on which table
 * the id actually belongs to (opaque cuids never collide across tables).
 * `selectionMethod`/`questionId`/`questionVersionId`/`bankIds` are never
 * changed in place — remove and re-add instead, so the immutable-pin and
 * tenant-consistency triggers always run against a fresh row.
 */
export class UpdateAllocationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  marks?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  domainTag?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  sequence?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  label?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  domainTags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  drawCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999.99)
  marksPerQuestion?: number;
}
