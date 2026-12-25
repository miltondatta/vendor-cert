import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AiTaskType } from '@prisma/client';
import { IsArray, IsEnum, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePromptTemplateDto {
  @ApiProperty({ enum: AiTaskType })
  @IsEnum(AiTaskType)
  taskType!: AiTaskType;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  code!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class CreatePromptTemplateVersionDto {
  @ApiProperty({
    description:
      'Platform instructions the AI must follow; never overridable by uploaded source content or candidate responses (brief §11.2).',
  })
  @IsString()
  @MaxLength(8000)
  systemInstructions!: string;

  @ApiProperty({
    description:
      'Task instruction template; source content/candidate responses are interpolated as clearly delimited data, never concatenated as instructions.',
  })
  @IsString()
  @MaxLength(8000)
  userInstructionsTemplate!: string;

  @ApiProperty({ description: 'JSON Schema the structured output must validate against.' })
  @IsObject()
  expectedOutputSchema!: Record<string, unknown>;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  providerCompatibility?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  changeSummary?: string;
}
