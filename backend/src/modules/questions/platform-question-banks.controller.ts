import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CreateQuestionBankDto } from './dto/create-question-bank.dto';
import { QuestionBankQueryDto } from './dto/question-bank-query.dto';
import { QuestionQueryDto } from './dto/question-query.dto';
import { UpdateQuestionBankDto } from './dto/update-question-bank.dto';
import { QuestionBanksService } from './question-banks.service';
import { QuestionsService } from './questions.service';

/**
 * Milestone 07 §6 — platform-owned question banks. Not publicly browsable
 * (unlike Milestone 06's certification catalog): the brief's own "may be
 * made available to approved Academies" implies a sharing/grant policy
 * that no endpoint in §16 actually specifies, so it is not built here —
 * see MILESTONE_07_REPORT.md §8. Every route needs `question_bank.manage`
 * / `question.manage`.
 */
@ApiTags('platform-admin-question-banks')
@Controller('platform-admin/question-banks')
export class PlatformQuestionBanksController {
  constructor(
    private readonly banks: QuestionBanksService,
    private readonly questions: QuestionsService,
  ) {}

  @Get()
  @RequirePermission('question_bank.manage')
  @ApiOperation({ summary: 'List platform-owned question banks.' })
  list(@Query() query: QuestionBankQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.list({ actorUserId: actor.id }, query);
  }

  @Get(':bankId')
  @RequirePermission('question_bank.manage')
  @ApiOperation({ summary: 'Question bank detail.' })
  getById(@Param('bankId') bankId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.getById({ actorUserId: actor.id }, bankId);
  }

  @Get(':bankId/questions')
  @RequirePermission('question.manage')
  @ApiOperation({ summary: 'Questions belonging to this bank.' })
  questionsFor(
    @Param('bankId') bankId: string,
    @Query() query: QuestionQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.list({ actorUserId: actor.id }, { ...query, bankId });
  }

  @Post()
  @RequirePermission('question_bank.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a platform-owned question bank.' })
  create(@Body() dto: CreateQuestionBankDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.create({ actorUserId: actor.id }, dto);
  }

  @Patch(':bankId')
  @RequirePermission('question_bank.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a question bank.' })
  update(
    @Param('bankId') bankId: string,
    @Body() dto: UpdateQuestionBankDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.update({ actorUserId: actor.id }, bankId, dto);
  }

  @Post(':bankId/activate')
  @RequirePermission('question_bank.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive → active.' })
  activate(@Param('bankId') bankId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.setStatus({ actorUserId: actor.id }, bankId, 'activate');
  }

  @Post(':bankId/deactivate')
  @RequirePermission('question_bank.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  deactivate(@Param('bankId') bankId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.setStatus({ actorUserId: actor.id }, bankId, 'deactivate');
  }

  @Post(':bankId/archive')
  @RequirePermission('question_bank.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active/inactive → archived (terminal).' })
  archive(@Param('bankId') bankId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.banks.setStatus({ actorUserId: actor.id }, bankId, 'archive');
  }
}
