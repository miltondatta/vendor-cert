import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { ReportingService } from './reporting.service';

/** Brief §4.11 — the reporting foundation, gated by the existing `reports.view` permission (already seeded, unused before this milestone). */
@ApiTags('evaluation-reporting')
@Controller('academies/:academyId')
@RequirePermission('reports.view')
export class ReportingController {
  constructor(private readonly reporting: ReportingService) {}

  @Get('examinations/:examinationId/reports/performance')
  @ApiOperation({ summary: 'Average score, pass/fail counts and percentages for one examination.' })
  performance(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reporting.examinationPerformance(actor.id, academyId, examinationId);
  }

  @Get('examinations/:examinationId/reports/attempts')
  @ApiOperation({ summary: 'Candidate attempt statistics (counts by status) for one examination.' })
  attempts(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reporting.attemptStatistics(actor.id, academyId, examinationId);
  }

  @Get('examinations/:examinationId/reports/sections')
  @ApiOperation({ summary: 'Section-level performance for one examination.' })
  sections(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reporting.sectionPerformance(actor.id, academyId, examinationId);
  }

  @Get('examinations/:examinationId/reports/questions')
  @ApiOperation({ summary: 'Question-level performance for one examination.' })
  questions(
    @Param('academyId') academyId: string,
    @Param('examinationId') examinationId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reporting.questionPerformance(actor.id, academyId, examinationId);
  }

  @Get('evaluations/status')
  @ApiOperation({
    summary: 'Evaluation processing status counts across the academy (optionally one examination).',
  })
  evaluationStatus(
    @Param('academyId') academyId: string,
    @Query('examinationId') examinationId: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.reporting.evaluationStatus(actor.id, academyId, examinationId);
  }
}
