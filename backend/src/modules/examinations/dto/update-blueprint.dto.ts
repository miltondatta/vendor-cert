import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CreateBlueprintDto } from './create-blueprint.dto';

export class UpdateBlueprintDto extends PartialType(CreateBlueprintDto) {
  @ApiPropertyOptional({ description: 'Why this edit was made (shown in version history).' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  revisionReason?: string;
}
