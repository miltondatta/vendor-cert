import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CandidateScope } from '../../auth/decorators/candidate-scope.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import type { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { EnrollmentsService } from './enrollments.service';

/** Brief §9/§18 — flat routes; see `EligibilityController`'s doc comment. */
@ApiTags('candidate-enrollments')
@Controller()
@CandidateScope()
@RequirePermission('exam.attempt')
export class EnrollmentsController {
  constructor(private readonly service: EnrollmentsService) {}

  @Post('examinations/:examinationId/enroll')
  @ApiOperation({ summary: 'Enroll the caller in this examination.' })
  enroll(@Param('examinationId') examinationId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.enroll(actor.id, examinationId);
  }

  @Get('enrollments/:enrollmentId')
  @ApiOperation({ summary: "View one of the caller's own enrollments." })
  getById(@Param('enrollmentId') enrollmentId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.getById(actor.id, enrollmentId);
  }

  @Post('enrollments/:enrollmentId/cancel')
  @ApiOperation({ summary: "Cancel one of the caller's own enrollments." })
  cancel(@Param('enrollmentId') enrollmentId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.cancel(actor.id, enrollmentId);
  }

  @Get('candidates/me/enrollments')
  @ApiOperation({ summary: "List the caller's own enrollments." })
  myEnrollments(@Query() query: PaginationQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.service.list(actor.id, query);
  }
}
