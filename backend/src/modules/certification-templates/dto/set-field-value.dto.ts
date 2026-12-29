import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateFieldState } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

/**
 * Task 2.10 "Associate source evidence" — `PUT …/:vid/fields/:path/evidence`
 * (`certification.template.create`, author-only, draft-only). Upserts the
 * field's declared state and, when the state is `known`, the evidence that
 * supports it. `unknown`/`not_disclosed`/`not_applicable` take no evidence
 * (design doc §9: "have no value" — nothing to cite) and `evidence` must
 * then be left out; a `known` value should normally have one, or
 * publication will be blocked later (§3's "What blocks publication").
 */
export class SetFieldValueDto {
  @ApiProperty({ enum: TemplateFieldState })
  @IsEnum(TemplateFieldState)
  state!: TemplateFieldState;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiPropertyOptional({ description: 'Required when state is "known".' })
  @ValidateIf((o: SetFieldValueDto) => o.state === TemplateFieldState.known)
  @IsString()
  sourceDocumentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  pageOrSection?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  quotation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  quotationFound?: boolean;
}
