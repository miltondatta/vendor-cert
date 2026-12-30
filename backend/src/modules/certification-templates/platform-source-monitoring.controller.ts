import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { DecideReviewTaskDto, LinkReviewTaskDto } from './dto/decide-review-task.dto';
import { ReviewTaskQueryDto } from './dto/review-task-query.dto';
import { SourceCheckQueryDto } from './dto/source-check-query.dto';
import { SourceMonitoringDashboardService } from './source-monitoring-dashboard.service';
import { SourceMonitoringService } from './source-monitoring.service';
import { SourceReviewTasksService } from './source-review-tasks.service';

/**
 * Phase 5B §11 (dashboard, reads) and §9/§10 (review-task triage). Reads
 * and triage actions use `certification.template.verify` — the same
 * Template Reviewer permission Phase 5A's dashboard and review endpoints
 * use. Triggering a manual check (`:authorityId/check-now`) needs
 * `authority.manage` instead: it actually makes (or, today, is refused
 * from making — see §3) an outbound request, which is an authority-level
 * governance action, not a template review.
 */
@ApiTags('platform-admin-source-monitoring')
@Controller('platform-admin/source-monitoring')
@RequirePermission('certification.template.verify')
export class PlatformSourceMonitoringController {
  constructor(
    private readonly dashboard: SourceMonitoringDashboardService,
    private readonly monitoring: SourceMonitoringService,
    private readonly reviewTasks: SourceReviewTasksService,
  ) {}

  @Get('summary')
  @ApiOperation({ summary: 'Counts for the source-monitoring overview: approved sources, possible changes, unavailable sources, expired policies, open/resolved review tasks.' })
  summary(@Query('authorityId') authorityId?: string) {
    return this.dashboard.summary(authorityId);
  }

  @Get('sources')
  @ApiOperation({ summary: 'One row per authority with a source policy: enabled/disabled, last check, next check due.' })
  sources(@Query('authorityId') authorityId?: string) {
    return this.dashboard.sources(authorityId);
  }

  @Get('checks')
  @ApiOperation({ summary: 'The check history, filterable by authority and result.' })
  listChecks(@Query() query: SourceCheckQueryDto) {
    return this.dashboard.listChecks(query);
  }

  @Post('authorities/:authorityId/check-now')
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Check this authority\'s source now, instead of waiting for the next scheduled sweep. Still refused if the policy does not authorize it.' })
  checkNow(@Param('authorityId') authorityId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.monitoring.checkOne(authorityId, new Date(), true, actor.id);
  }

  @Get('review-tasks')
  @ApiOperation({ summary: 'Review tasks created from a possible source change, filterable by template, authority and status.' })
  listReviewTasks(@Query() query: ReviewTaskQueryDto) {
    return this.reviewTasks.list(query);
  }

  @Get('review-tasks/:id')
  @ApiOperation({ summary: 'One review task, with the template, authority and triggering check named.' })
  getReviewTask(@Param('id') id: string) {
    return this.reviewTasks.getById(id);
  }

  @Post('review-tasks/:id/mark-relevant')
  @SensitiveWrite()
  @ApiOperation({ summary: 'This possible change is worth acting on.' })
  markRelevant(@Param('id') id: string, @Body() dto: DecideReviewTaskDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.markRelevant(actor.id, id, dto.note);
  }

  @Post('review-tasks/:id/mark-irrelevant')
  @SensitiveWrite()
  @ApiOperation({ summary: 'This possible change does not concern the certification itself.' })
  markIrrelevant(@Param('id') id: string, @Body() dto: DecideReviewTaskDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.markIrrelevant(actor.id, id, dto.note);
  }

  @Post('review-tasks/:id/mark-investigating')
  @SensitiveWrite()
  @ApiOperation({ summary: 'More looking is needed before deciding.' })
  markInvestigating(@Param('id') id: string, @Body() dto: DecideReviewTaskDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.markInvestigating(actor.id, id, dto.note);
  }

  @Post('review-tasks/:id/close')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Close this review task.' })
  close(@Param('id') id: string, @Body() dto: DecideReviewTaskDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.close(actor.id, id, dto.note);
  }

  @Post('review-tasks/:id/link-change-report')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Associate this task with an existing Academy change report it corroborates. Never changes that report.' })
  linkChangeReport(@Param('id') id: string, @Body() dto: LinkReviewTaskDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.linkChangeReport(actor.id, id, dto.changeReportId);
  }

  @Post('review-tasks/:id/create-draft')
  @RequirePermission('certification.template.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Start an ordinary new draft version of the template this task is about.' })
  createDraft(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.reviewTasks.createDraft(actor.id, id);
  }
}
