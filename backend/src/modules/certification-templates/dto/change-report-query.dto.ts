import { ApiPropertyOptional } from '@nestjs/swagger';
import { TemplateChangeReportCategory, TemplateChangeReportStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class ChangeReportQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TemplateChangeReportStatus })
  @IsOptional()
  @IsEnum(TemplateChangeReportStatus)
  status?: TemplateChangeReportStatus;

  @ApiPropertyOptional({ enum: TemplateChangeReportCategory })
  @IsOptional()
  @IsEnum(TemplateChangeReportCategory)
  category?: TemplateChangeReportCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  templateId?: string;
}
