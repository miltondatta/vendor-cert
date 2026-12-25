import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { ResultsService } from './results.service';

/** Brief §4.9 — mirrors `ExaminationSessionsController`'s flat `sessions/:sessionId/...` + `candidates/me/...` convention exactly; no `:academyId` segment, so `@CandidateScope()` is the tenant-resolution signal (see that decorator's own file header). */
@ApiTags('candidate-results')
@Controller()
@CandidateScope()
@RequirePermission('exam.attempt')
export class ResultsController {
  constructor(private readonly results: ResultsService) {}

  @Get('candidates/me/results')
  @ApiOperation({ summary: "List the candidate's own released results." })
  myResults(@Query() query: PaginationQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.myResults(actor.id, query);
  }

  @Get('sessions/:sessionId/result')
  @ApiOperation({
    summary: 'Full result detail for one session (sections + question-level breakdown).',
  })
  getResult(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.getResult(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/result/summary')
  @ApiOperation({
    summary: 'Result summary for one session (score, percentage, pass/fail, grade).',
  })
  getSummary(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.getSummary(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/result/sections')
  @ApiOperation({ summary: 'Section-level performance for one session.' })
  getSections(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.getSections(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/result/questions')
  @ApiOperation({ summary: 'Question-level breakdown for one session, subject to release policy.' })
  getQuestions(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.getQuestions(actor.id, sessionId);
  }

  @Get('sessions/:sessionId/result/history')
  @ApiOperation({ summary: 'Every released result version for one session, most recent first.' })
  getHistory(@Param('sessionId') sessionId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.results.getHistory(actor.id, sessionId);
  }
}
