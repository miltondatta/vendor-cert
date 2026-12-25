import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { AcademyResultsService } from './academy-results.service';
import { ReEvaluateDto } from './dto/re-evaluate.dto';
import { ReleaseResultDto } from './dto/release-result.dto';
import { ResultsQueryDto } from './dto/results-query.dto';

/** Brief §4.10 — Academy-scoped result management, `result.view`/`result.evaluate`/`result.release` gated per route. */
@ApiTags('academy-results')
@Controller('academies/:academyId')
export class AcademyResultsController {
  constructor(private readonly results: AcademyResultsService) {}

  @Get('results')
  @RequirePermission('result.view')
  @ApiOperation({ summary: "List this academy's examination results, with search/filter." })
  list(
    @Param('academyId') academyId: string,
    @Query() query: ResultsQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.list(actor.id, academyId, query);
  }

  @Get('results/:resultId')
  @RequirePermission('result.view')
  @ApiOperation({ summary: 'Full result detail, including rubric criterion marks.' })
  getById(
    @Param('academyId') academyId: string,
    @Param('resultId') resultId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.getById(actor.id, academyId, resultId);
  }

  @Get('attempts/:attemptId/result-history')
  @RequirePermission('result.view')
  @ApiOperation({
    summary: 'Every result version for one attempt (all release states, staff view).',
  })
  getHistory(
    @Param('academyId') academyId: string,
    @Param('attemptId') attemptId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.getHistory(actor.id, academyId, attemptId);
  }

  @Get('evaluations/pending')
  @RequirePermission('result.evaluate')
  @ApiOperation({ summary: 'Subjective questions awaiting manual evaluation, oldest first.' })
  pendingManualEvaluations(
    @Param('academyId') academyId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.pendingManualEvaluations(actor.id, academyId, query);
  }

  @Post('results/:resultId/approve')
  @RequirePermission('result.release')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Approve a result (pending_review -> approved).' })
  approve(
    @Param('academyId') academyId: string,
    @Param('resultId') resultId: string,
    @Body() dto: ReleaseResultDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.transitionRelease(actor.id, academyId, resultId, 'approve', dto);
  }

  @Post('results/:resultId/release')
  @RequirePermission('result.release')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Release a result to the candidate.' })
  release(
    @Param('academyId') academyId: string,
    @Param('resultId') resultId: string,
    @Body() dto: ReleaseResultDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.transitionRelease(actor.id, academyId, resultId, 'release', dto);
  }

  @Post('results/:resultId/withhold')
  @RequirePermission('result.release')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Withhold a result from the candidate.' })
  withhold(
    @Param('academyId') academyId: string,
    @Param('resultId') resultId: string,
    @Body() dto: ReleaseResultDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.transitionRelease(actor.id, academyId, resultId, 'withhold', dto);
  }

  @Post('attempts/:attemptId/re-evaluate')
  @RequirePermission('result.evaluate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Initiate an authorized re-evaluation of this attempt.' })
  reEvaluate(
    @Param('academyId') academyId: string,
    @Param('attemptId') attemptId: string,
    @Body() dto: ReEvaluateDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.results.initiateReEvaluation(actor.id, academyId, attemptId, dto);
  }
}
