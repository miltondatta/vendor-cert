import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CheckDuplicatesDto } from './dto/check-duplicates.dto';
import { CreateQuestionDto } from './dto/create-question.dto';
import { QuestionQueryDto } from './dto/question-query.dto';
import { ReviewActionDto } from './dto/review-action.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { QuestionsService } from './questions.service';

/**
 * Milestone 07 §8/§10/§11/§12/§16 — Academy-owned questions, nested under
 * `/academies/:academyId/...` for the same `TenantGuard` reason as
 * `QuestionBanksController`. `check-duplicates` is registered before the
 * `:questionId` routes so Nest matches the literal segment first (same
 * ordering care as Milestone 06's association history route).
 */
@ApiTags('academy-questions')
@Controller('academies/:academyId/questions')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  @RequirePermission('question.view')
  @ApiOperation({ summary: "Search/filter this Academy's own questions." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: QuestionQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.list({ actorUserId: actor.id, academyId }, query);
  }

  @Post('check-duplicates')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'Flag potential duplicate questions within a bank (brief §14).' })
  checkDuplicates(
    @Param('academyId') academyId: string,
    @Body() dto: CheckDuplicatesDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.checkDuplicates({ actorUserId: actor.id, academyId }, dto);
  }

  @Post()
  @RequirePermission('question.create')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a draft question.' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateQuestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Get(':questionId')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'Question detail with its current version.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.getById({ actorUserId: actor.id, academyId }, questionId);
  }

  @Get(':questionId/versions')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'Full version history.' })
  versions(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.versions({ actorUserId: actor.id, academyId }, questionId);
  }

  @Get(':questionId/versions/:versionId')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'One specific immutable version.' })
  versionById(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.versionById({ actorUserId: actor.id, academyId }, questionId, versionId);
  }

  @Get(':questionId/reviews')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'Review decision history for this question.' })
  history(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.history({ actorUserId: actor.id, academyId }, questionId);
  }

  @Patch(':questionId')
  @RequirePermission('question.update')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Edit in place while the current version is draft; otherwise creates a new version (brief §10).',
  })
  update(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.update({ actorUserId: actor.id, academyId }, questionId, dto);
  }

  @Post(':questionId/submit-review')
  @RequirePermission('question.update')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft → in_review.' })
  submitForReview(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.submitForReview({ actorUserId: actor.id, academyId }, questionId);
  }

  @Post(':questionId/approve')
  @RequirePermission('question.review')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'in_review → approved. The author may not approve their own submission.',
  })
  approve(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.approve({ actorUserId: actor.id, academyId }, questionId, dto);
  }

  @Post(':questionId/reject')
  @RequirePermission('question.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → rejected. A note is required.' })
  reject(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.reject({ actorUserId: actor.id, academyId }, questionId, dto);
  }

  @Post(':questionId/request-revision')
  @RequirePermission('question.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → changes_requested. A note is required.' })
  requestRevision(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.requestRevision({ actorUserId: actor.id, academyId }, questionId, dto);
  }

  @Post(':questionId/publish')
  @RequirePermission('question.review')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'approved → published; any prior published version becomes superseded.',
  })
  publish(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.publish({ actorUserId: actor.id, academyId }, questionId);
  }

  @Post(':questionId/unpublish')
  @RequirePermission('question.review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'published → approved (brief §12 "unpublish where permitted").' })
  unpublish(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.unpublish({ actorUserId: actor.id, academyId }, questionId);
  }

  @Post(':questionId/archive')
  @RequirePermission('question.update')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Any status → archived (terminal; history is preserved, never deleted).',
  })
  archive(
    @Param('academyId') academyId: string,
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.archive({ actorUserId: actor.id, academyId }, questionId);
  }
}
