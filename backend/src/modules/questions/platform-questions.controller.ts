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

/** Milestone 07 §6/§8 — platform-owned questions, gated entirely by `question.manage`. */
@ApiTags('platform-admin-questions')
@Controller('platform-admin/questions')
@RequirePermission('question.manage')
export class PlatformQuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  @ApiOperation({ summary: 'Search/filter platform-owned questions.' })
  list(@Query() query: QuestionQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.list({ actorUserId: actor.id }, query);
  }

  @Post('check-duplicates')
  @ApiOperation({ summary: 'Flag potential duplicate questions within a bank.' })
  checkDuplicates(@Body() dto: CheckDuplicatesDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.checkDuplicates({ actorUserId: actor.id }, dto);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a draft question.' })
  create(@Body() dto: CreateQuestionDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.create({ actorUserId: actor.id }, dto);
  }

  @Get(':questionId')
  @ApiOperation({ summary: 'Question detail with its current version.' })
  getById(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.getById({ actorUserId: actor.id }, questionId);
  }

  @Get(':questionId/versions')
  @ApiOperation({ summary: 'Full version history.' })
  versions(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.versions({ actorUserId: actor.id }, questionId);
  }

  @Get(':questionId/versions/:versionId')
  @ApiOperation({ summary: 'One specific immutable version.' })
  versionById(
    @Param('questionId') questionId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.versionById({ actorUserId: actor.id }, questionId, versionId);
  }

  @Get(':questionId/reviews')
  @ApiOperation({ summary: 'Review decision history for this question.' })
  history(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.history({ actorUserId: actor.id }, questionId);
  }

  @Patch(':questionId')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Edit in place while draft; otherwise creates a new version.' })
  update(
    @Param('questionId') questionId: string,
    @Body() dto: UpdateQuestionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.update({ actorUserId: actor.id }, questionId, dto);
  }

  @Post(':questionId/submit-review')
  @SensitiveWrite()
  @ApiOperation({ summary: 'draft → in_review.' })
  submitForReview(
    @Param('questionId') questionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.submitForReview({ actorUserId: actor.id }, questionId);
  }

  @Post(':questionId/approve')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'in_review → approved. The author may not approve their own submission.',
  })
  approve(
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.approve({ actorUserId: actor.id }, questionId, dto);
  }

  @Post(':questionId/reject')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → rejected. A note is required.' })
  reject(
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.reject({ actorUserId: actor.id }, questionId, dto);
  }

  @Post(':questionId/request-revision')
  @SensitiveWrite()
  @ApiOperation({ summary: 'in_review → changes_requested. A note is required.' })
  requestRevision(
    @Param('questionId') questionId: string,
    @Body() dto: ReviewActionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.requestRevision({ actorUserId: actor.id }, questionId, dto);
  }

  @Post(':questionId/publish')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'approved → published; any prior published version becomes superseded.',
  })
  publish(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.publish({ actorUserId: actor.id }, questionId);
  }

  @Post(':questionId/unpublish')
  @SensitiveWrite()
  @ApiOperation({ summary: 'published → approved.' })
  unpublish(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.unpublish({ actorUserId: actor.id }, questionId);
  }

  @Post(':questionId/archive')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Any status → archived (terminal).' })
  archive(@Param('questionId') questionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.questions.archive({ actorUserId: actor.id }, questionId);
  }
}
