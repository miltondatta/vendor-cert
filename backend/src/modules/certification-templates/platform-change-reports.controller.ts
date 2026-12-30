import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { sendDocument } from '../organization-applications/my-applications.controller';
import { ChangeReportQueryDto } from './dto/change-report-query.dto';
import { DecideChangeReportDto } from './dto/decide-change-report.dto';
import { PlatformChangeReportsService } from './platform-change-reports.service';

/**
 * Phase 5A §9 — the Platform Admin queue over Academy change reports.
 * Gated by `certification.template.verify`, the same permission that
 * reviews a template version, except starting a draft from an accepted
 * report, which needs `certification.template.create` — the same
 * permission that creates any other draft.
 */
@ApiTags('platform-admin-template-change-reports')
@Controller('platform-admin/certification-templates/change-reports')
@RequirePermission('certification.template.verify')
export class PlatformChangeReportsController {
  constructor(private readonly reports: PlatformChangeReportsService) {}

  @Get()
  @ApiOperation({ summary: 'The change-report queue, filterable by status, category and template.' })
  list(@Query() query: ChangeReportQueryDto) {
    return this.reports.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One change report, with the Academy and template named.' })
  getById(@Param('id') id: string) {
    return this.reports.getById(id);
  }

  @Get(':id/document')
  @ApiOperation({ summary: 'The document an Academy attached to its report, if any.' })
  async downloadDocument(@Param('id') id: string, @Res() response: Response): Promise<void> {
    sendDocument(response, await this.reports.downloadDocument(id));
  }

  @Post(':id/request-clarification')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Ask the Academy for more detail before deciding.' })
  requestClarification(
    @Param('id') id: string,
    @Body() dto: DecideChangeReportDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.requestClarification(actor.id, id, dto.note);
  }

  @Post(':id/accept')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Accept the report for investigation. Does not itself change the template.' })
  accept(
    @Param('id') id: string,
    @Body() dto: DecideChangeReportDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.accept(actor.id, id, dto.note);
  }

  @Post(':id/reject')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Reject the report, with an explanation.' })
  reject(
    @Param('id') id: string,
    @Body() dto: DecideChangeReportDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.reject(actor.id, id, dto.note);
  }

  @Post(':id/close')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Close the report.' })
  close(
    @Param('id') id: string,
    @Body() dto: DecideChangeReportDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reports.close(actor.id, id, dto.note);
  }

  @Post(':id/create-draft')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Start an ordinary new draft version of the template this report is about.' })
  createDraft(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.reports.createDraft(actor.id, id);
  }
}
