import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BlueprintSourceType } from '@prisma/client';
import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateBlueprintDiscoveryRequestDto {
  @ApiProperty()
  @IsString()
  certificationId!: string;
}

export class UploadBlueprintSourceDto {
  @ApiProperty({
    enum: BlueprintSourceType,
    description:
      'A human assertion of provenance at upload time (brief §5.1) — never auto-set to "official" by the system.',
  })
  @IsEnum(BlueprintSourceType)
  sourceType!: BlueprintSourceType;
}

export class BlueprintReviewDecisionDto {
  @ApiProperty({ enum: ['approve', 'reject'] })
  @IsIn(['approve', 'reject'])
  decision!: 'approve' | 'reject';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

export class ArchiveBlueprintVersionDto {
  @ApiPropertyOptional({ description: 'Why the version is archived. Refused when missing.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
