import { Body, Controller, Delete, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AssignVerifierDto } from './dto/assign-verifier.dto';
import { TemplateAssignmentService } from './template-assignment.service';
import { TemplateReviewerDashboardService } from './template-reviewer-dashboard.service';

/**
 * Milestone 01 §5/§6 — Platform Admin's "Assign Verifier" action, and the
 * Template Reviewer's own "my assigned templates" dashboard. Registered
 * before `PlatformCertificationTemplatesController` in the module (same
 * reason `PlatformChangeReportsController` is): `verifiers/eligible`,
 * `my-assignments` and `:id/assignment` must not be swallowed by that
 * controller's bare `@Get(':id')`.
 */
@ApiTags('platform-admin-certification-template-assignments')
@Controller('platform-admin/certification-templates')
export class PlatformTemplateAssignmentsController {
  constructor(
    private readonly assignments: TemplateAssignmentService,
    private readonly dashboard: TemplateReviewerDashboardService,
  ) {}

  @Get('verifiers/eligible')
  @RequirePermission('certification.template.assign')
  @ApiOperation({ summary: 'Platform accounts holding Template Reviewer (or Super Admin), for the assign-verifier picker.' })
  eligibleVerifiers() {
    return this.assignments.eligibleVerifiers();
  }

  @Get('my-assignments')
  @RequirePermission('certification.template.verify')
  @ApiOperation({
    summary:
      'The signed-in Template Reviewer’s own dashboard: templates assigned to them, grouped by tab. Computed from the caller’s identity only — never a client-supplied user id.',
  })
  myAssignments(@Query('tab') tab: string | undefined, @CurrentUser() actor: AuthenticatedUser) {
    return this.dashboard.myAssignments(actor.id, tab);
  }

  @Get(':id/assignment')
  @RequirePermission('certification.template.assign')
  @ApiOperation({ summary: 'This template’s current assignment, and its full assignment history.' })
  assignmentDetail(@Param('id') id: string) {
    return this.assignments.assignmentDetail(id);
  }

  @Post(':id/assignment')
  @RequirePermission('certification.template.assign')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Assign, or reassign, which Template Reviewer this template belongs to.' })
  assign(
    @Param('id') id: string,
    @Body() dto: AssignVerifierDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.assign(actor.id, id, dto.userId, dto.note);
  }

  @Delete(':id/assignment')
  @RequirePermission('certification.template.assign')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Remove this template’s active assignment, leaving it unassigned.' })
  remove(
    @Param('id') id: string,
    @Query('reason') reason: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.assignments.remove(actor.id, id, reason);
  }
}
