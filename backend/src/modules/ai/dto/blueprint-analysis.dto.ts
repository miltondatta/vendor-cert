import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateBlueprintAnalysisRunDto {
  @ApiProperty()
  @IsString()
  certificationId!: string;

  @ApiPropertyOptional({
    description: "Defaults to the certification's current approved blueprint version, if any.",
  })
  @IsOptional()
  @IsString()
  blueprintVersionId?: string;
}

export class FindingDecisionDto {
  @ApiProperty()
  @IsString()
  findingId!: string;

  @ApiProperty({ enum: ['accepted', 'dismissed'] })
  @IsIn(['accepted', 'dismissed'])
  decision!: 'accepted' | 'dismissed';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
