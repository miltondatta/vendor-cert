import { ApiPropertyOptional } from '@nestjs/swagger';
import { CertificationExamStatus } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

export class CertificationExamQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CertificationExamStatus })
  @IsOptional()
  @IsEnum(CertificationExamStatus)
  status?: CertificationExamStatus;
}
