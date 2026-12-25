import { ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionBankStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class QuestionBankQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ enum: QuestionBankStatus })
  @IsOptional()
  @IsEnum(QuestionBankStatus)
  status?: QuestionBankStatus;

  @ApiPropertyOptional({ description: 'Case-insensitive keyword match against name/description.' })
  @IsOptional()
  @IsString()
  q?: string;
}
