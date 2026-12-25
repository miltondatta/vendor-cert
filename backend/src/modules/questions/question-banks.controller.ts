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
 * Milestone 07 §6/§16. The brief's own §16 illustrative paths are flat
 * (`/api/v1/question-banks`); nested under `/academies/:academyId/...`
 * instead, like every other Academy-owned resource since Milestone 05 —
 * `TenantGuard` resolves tenant context from this path param, which a flat
 * path has no way to supply. See MILESTONE_07_REPORT.md §1 (same
 * deviation precedent as Milestone 06's association routes).
 */
@ApiTags('academy-question-banks')
@Controller('academies/:academyId/question-banks')
export class QuestionBanksController {
  constructor(
    private readonly banks: QuestionBanksService,
    private readonly questions: QuestionsService,
  ) {}

  @Get()
  @RequirePermission('qb.view')
  @ApiOperation({ summary: "List this Academy's own question banks." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: QuestionBankQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.list({ actorUserId: actor.id, academyId }, query);
  }

  @Get(':bankId')
  @RequirePermission('qb.view')
  @ApiOperation({ summary: 'Question bank detail.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.getById({ actorUserId: actor.id, academyId }, bankId);
  }

  @Get(':bankId/questions')
  @RequirePermission('question.view')
  @ApiOperation({ summary: 'Questions belonging to this bank.' })
  questionsFor(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @Query() query: QuestionQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.questions.list({ actorUserId: actor.id, academyId }, { ...query, bankId });
  }

  @Post()
  @RequirePermission('qb.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create an Academy-owned question bank.' })
  create(
    @Param('academyId') academyId: string,
    @Body() dto: CreateQuestionBankDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.create({ actorUserId: actor.id, academyId }, dto);
  }

  @Patch(':bankId')
  @RequirePermission('qb.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Update a question bank.' })
  update(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @Body() dto: UpdateQuestionBankDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.update({ actorUserId: actor.id, academyId }, bankId, dto);
  }

  @Post(':bankId/activate')
  @RequirePermission('qb.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive → active.' })
  activate(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.setStatus({ actorUserId: actor.id, academyId }, bankId, 'activate');
  }

  @Post(':bankId/deactivate')
  @RequirePermission('qb.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → inactive.' })
  deactivate(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.setStatus({ actorUserId: actor.id, academyId }, bankId, 'deactivate');
  }

  @Post(':bankId/archive')
  @RequirePermission('qb.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active/inactive → archived (terminal).' })
  archive(
    @Param('academyId') academyId: string,
    @Param('bankId') bankId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.banks.setStatus({ actorUserId: actor.id, academyId }, bankId, 'archive');
  }
}
