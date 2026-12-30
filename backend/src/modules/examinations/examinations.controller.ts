import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { ChangeDatesDto } from './dto/change-dates.dto';
import { CreateExaminationDto } from './dto/create-examination.dto';
import { ExaminationQueryDto } from './dto/examination-query.dto';
import { ExaminationReviewActionDto } from './dto/examination-review-action.dto';
import { UpdateExaminationDto } from './dto/update-examination.dto';
import { ExaminationsService } from './examinations.service';

/**
 * Milestone 08 §18 — nested under `/academies/:academyId/...`, not the
 * brief's own flat `/examinations` suggestion (`TenantGuard` resolves
 * tenant context from the `:academyId` path param — same deviation,
 * same justification, as Milestones 06/07). `pending-reviews` answers the
 * brief's explicitly-named `GET /examination-reviews/pending`; approve/
 * reject/request-revision stay sub-routes of the examination itself rather
 * than a separate `:reviewId` resource, for the same reason Milestone 07
 * kept question reviews off their own resource (`ExaminationReview` is an
 * append-only audit trail, not independently addressable).
 */
@ApiTags('examinations')
@Controller('academies/:academyId/examinations')
export class ExaminationsController {
  constructor(private readonly examinations: ExaminationsService) {}

  @Get()
  @RequirePermission('examination.view')
  @ApiOperation({ summary: "List this Academy's examinations." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: ExaminationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.list(actor.id, academyId, query);
  }

  @Get('pending-reviews')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'Examinations whose current blueprint is awaiting review (brief §18).' })
  pendingReviews(
    @Param('academyId') academyId: string,
    @Query() query: ExaminationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.pendingReviews(actor.id, academyId, query);
  }

  @Get('summary')
  @RequirePermission('examination.view')
  @ApiOperation({
    summary: 'How many examinations are in each state.',
  })
  summary(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.examinations.summary(actor.id, academyId);
  }

  @Get('options')
  @RequirePermission('examination.create')
  @ApiOperation({
    summary: 'The certifications and evaluation methods a new examination can use.',
  })
  options(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.examinations.options(actor.id, academyId);
  }

  @Get(':examinationId')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'One examination, with its current blueprint summary.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.getById(actor.id, academyId, examinationId);
  }

  @Get(':examinationId/preview')
  @RequirePermission('examination.view')
  @ApiOperation({
    summary: 'Structure/counts/distribution preview — never raw answer content (brief §17).',
  })
  preview(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.preview(actor.id, academyId, examinationId);
  }

  @Get(':examinationId/history')
  @RequirePermission('examination.view')
  @ApiOperation({ summary: 'Review decision history for this examination.' })
  history(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.history(actor.id, academyId, examinationId);
  }

  @Get(':examinationId/review-readiness')
  @RequirePermission('examination.view')
  @ApiOperation({
    summary: 'Whether somebody independent can review the current version, and why not.',
  })
  reviewReadiness(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.reviewReadiness(actor.id, academyId, examinationId);
  }

  @Post()
  @RequirePermission('examination.create')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Create a new examination (no blueprint yet — see POST .../blueprints).',
  })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateExaminationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.create(actor.id, academyId, dto);
  }

  @Patch(':examinationId')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: "Edit the examination's own metadata (not its blueprint)." })
  update(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: UpdateExaminationDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.update(actor.id, academyId, examinationId, dto);
  }

  @Post(':examinationId/activate')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'inactive → active (operational availability; requires a published blueprint).',
  })
  activate(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.activate(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/deactivate')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive (operational availability).' })
  deactivate(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.deactivate(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/archive')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Any status → archived (terminal; history preserved, never deleted).' })
  archive(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.archive(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/submit-review')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Current blueprint: draft/changes_requested → in_review.' })
  submitForReview(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.submitForReview(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/withdraw-review')
  @RequirePermission('exam.manage')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Current version: in_review → draft.',
  })
  withdrawFromReview(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.withdrawFromReview(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/approve')
  @RequirePermission('exam.grade')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'in_review → approved. The author may not approve their own submission.',
  })
  approve(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: ExaminationReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.approve(actor.id, academyId, examinationId, dto);
  }

  @Post(':examinationId/reject')
  @RequirePermission('exam.grade')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → rejected. A note is required.' })
  reject(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: ExaminationReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.reject(actor.id, academyId, examinationId, dto);
  }

  @Post(':examinationId/request-revision')
  @RequirePermission('exam.grade')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → changes_requested. A note is required.' })
  requestRevision(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: ExaminationReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.requestRevision(actor.id, academyId, examinationId, dto);
  }

  @Post(':examinationId/publish')
  @RequirePermission('examination.publish')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'approved → published: resolves rule-based pools, snapshots the blueprint, locks it immutable; the examination becomes "active".',
  })
  publish(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.publish(actor.id, academyId, examinationId);
  }

  @Post(':examinationId/unpublish')
  @RequirePermission('examination.publish')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Withdraws the published version for good (published → superseded); the examination becomes "inactive".',
  })
  unpublish(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.unpublish(actor.id, academyId, examinationId);
  }

  @Patch(':examinationId/dates')
  @RequirePermission('examination.publish')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Published examination: change its end date and enrolment deadline, and nothing else.',
  })
  changeDates(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @Body() dto: ChangeDatesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.examinations.changeDates(actor.id, academyId, examinationId, dto);
  }
}
