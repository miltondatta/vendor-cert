import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademiesAdminService } from './academies-admin.service';
import { ApplicationDecisionDto } from './dto/application-decision.dto';
import { ListAcademiesQueryDto } from './dto/list-academies-query.dto';
import { RegisterAcademyDto } from './dto/register-academy.dto';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';

/**
 * Brief §8/§9. `@AllowCrossTenant()` at the class level: every route here
 * is a deliberately cross-tenant platform operation — a Platform Admin is
 * never expected to already hold a membership row in the academy they are
 * reviewing/approving/suspending (RBAC_DESIGN.md §4; see TenantGuard's own
 * doc comment). `PermissionGuard`'s platform-scope permission check still
 * fully applies underneath this — only the membership check is skipped.
 */
@ApiTags('platform-admin-academies')
@Controller('platform-admin/academies')
@AllowCrossTenant()
export class AcademiesAdminController {
  constructor(private readonly academies: AcademiesAdminService) {}

  @Get()
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'List/search academies.' })
  list(@Query() query: ListAcademiesQueryDto) {
    return this.academies.list(query);
  }

  @Get('pending')
  @RequirePermission('academy.approve')
  @ApiOperation({
    summary: 'Applications awaiting a decision (pending_review/under_review/more_info_required).',
  })
  pending(@Query() query: ListAcademiesQueryDto) {
    return this.academies.pendingApplications(query);
  }

  @Get(':academyId')
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'Academy detail, with its application(s) and documents.' })
  getById(@Param('academyId') academyId: string) {
    return this.academies.getById(academyId);
  }

  @Get(':academyId/history')
  @RequirePermission('academy.view')
  @ApiOperation({
    summary: 'Combined application-review timeline and administrative audit history.',
  })
  history(@Param('academyId') academyId: string) {
    return this.academies.history(academyId);
  }

  @Post()
  @RequirePermission('academy.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Register a new academy + its application (admin-initiated).' })
  register(@Body() dto: RegisterAcademyDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.academies.register(actor.id, dto);
  }

  @Post(':academyId/mark-under-review')
  @RequirePermission('academy.approve')
  @SensitiveWrite()
  @ApiOperation({ summary: 'pending_review → under_review (claims the application for review).' })
  markUnderReview(
    @Param('academyId') academyId: string,
    @Body() dto: ApplicationDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.decide(actor.id, academyId, 'mark_under_review', dto);
  }

  @Post(':academyId/approve')
  @RequirePermission('academy.approve')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Approve the application. Does not itself activate the academy — see /activate.',
  })
  approve(
    @Param('academyId') academyId: string,
    @Body() dto: ApplicationDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.decide(actor.id, academyId, 'approve', dto);
  }

  @Post(':academyId/reject')
  @RequirePermission('academy.approve')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'Reject the application (reason required). Also sets the academy itself to rejected.',
  })
  reject(
    @Param('academyId') academyId: string,
    @Body() dto: ApplicationDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.decide(actor.id, academyId, 'reject', dto);
  }

  @Post(':academyId/request-information')
  @RequirePermission('academy.approve')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Send the application back for more information.' })
  requestInformation(
    @Param('academyId') academyId: string,
    @Body() dto: ApplicationDecisionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.decide(actor.id, academyId, 'request_information', dto);
  }

  @Post(':academyId/activate')
  @RequirePermission('academy.activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'pending (with an approved application) or suspended → active.' })
  activate(
    @Param('academyId') academyId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.setAcademyStatus(actor.id, academyId, 'activate', dto.reason);
  }

  @Post(':academyId/suspend')
  @RequirePermission('academy.suspend')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → suspended.' })
  suspend(
    @Param('academyId') academyId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.setAcademyStatus(actor.id, academyId, 'suspend', dto.reason);
  }

  @Post(':academyId/terminate')
  @RequirePermission('academy.terminate')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'active or suspended → terminated (terminal; historical data is preserved, not deleted).',
  })
  terminate(
    @Param('academyId') academyId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.academies.setAcademyStatus(actor.id, academyId, 'terminate', dto.reason);
  }
}
