import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademiesAdminService } from './academies-admin.service';
import { ListAcademiesQueryDto } from './dto/list-academies-query.dto';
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

  @Get(':academyId')
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'Academy detail, with the status of its application(s).' })
  getById(@Param('academyId') academyId: string) {
    return this.academies.getById(academyId);
  }

  @Get(':academyId/history')
  @RequirePermission('academy.view')
  @ApiOperation({
    summary: 'Audit entries of this academy and its application(s).',
  })
  history(@Param('academyId') academyId: string) {
    return this.academies.history(academyId);
  }

  @Post(':academyId/activate')
  @RequirePermission('academy.activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'suspended → active.' })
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
