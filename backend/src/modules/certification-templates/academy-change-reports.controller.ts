import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { MAX_DOCUMENT_BYTES } from '../organization-applications/application-documents.service';
import { AcademyChangeReportsService } from './academy-change-reports.service';
import { CreateChangeReportDto } from './dto/create-change-report.dto';

/**
 * Phase 5A §9 — an Academy's own "Report a Change" on a published official
 * template. Reading needs `examination.view`, submitting `exam.manage` — no
 * new permission, the same split `AcademyTemplatesController` already uses.
 */
@ApiTags('academy-template-change-reports')
@Controller('academies/:academyId/exam-templates/change-reports')
@RequirePermission('examination.view')
export class AcademyChangeReportsController {
  constructor(private readonly reports: AcademyChangeReportsService) {}

  @Get()
  @ApiOperation({ summary: 'This Academy’s own change reports, optionally for one template.' })
  listMine(
    @Param('academyId') academyId: string,
    @Query('templateId') templateId: string | undefined,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.listMine(actor.id, academyId, templateId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One of this Academy’s own change reports.' })
  getMine(
    @Param('academyId') academyId: string,
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.getMine(actor.id, academyId, id);
  }

  @Post()
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DOCUMENT_BYTES } }))
  @ApiOperation({ summary: 'Report a suspected change in a published official template.' })
  submit(
    @Param('academyId') academyId: string,
    @Body() dto: CreateChangeReportDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    if (file && !file.buffer) throw new BadRequestException('The uploaded file could not be read.');
    return this.reports.submit(actor.id, academyId, dto, file);
  }
}
