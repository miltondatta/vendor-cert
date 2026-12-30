import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';

/** What an Academy can narrow the published official templates by. */
export class CatalogueQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the title or code.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  authorityId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  certificationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'The name of a domain of the published version.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  domain?: string;
}
