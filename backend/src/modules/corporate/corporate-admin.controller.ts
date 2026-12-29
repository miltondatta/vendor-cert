import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { StatusReasonDto } from '../../common/dto/status-reason.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CorporateWorkspaceService } from './corporate-workspace.service';

/**
 * Brief §4. Mirrors `AcademiesAdminController` exactly — platform
 * governance over Corporate workspaces (registration, approval,
 * lifecycle), never a tenant member's own self-service surface (see
 * `CorporateWorkspaceController` for that).
 */
@ApiTags('platform-admin-corporate')
@Controller('platform-admin/corporate')
@AllowCrossTenant()
export class CorporateAdminController {
  constructor(private readonly workspace: CorporateWorkspaceService) {}

  @Get()
  @RequirePermission('corporate.view')
  @ApiOperation({ summary: 'List/search corporate workspaces.' })
  list(@Query() query: PaginationQueryDto) {
    return this.workspace.list(query);
  }

  @Get(':corporateId')
  @RequirePermission('corporate.view')
  @ApiOperation({ summary: 'Corporate workspace detail.' })
  getById(@Param('corporateId') corporateId: string) {
    return this.workspace.getByIdAdmin(corporateId);
  }

  @Get(':corporateId/history')
  @RequirePermission('corporate.view')
  @ApiOperation({ summary: 'Administrative audit history for this corporate workspace.' })
  history(@Param('corporateId') corporateId: string) {
    return this.workspace.history(corporateId);
  }

  @Post(':corporateId/activate')
  @RequirePermission('corporate.activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'inactive or suspended → active.' })
  activate(
    @Param('corporateId') corporateId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.setStatus(actor.id, corporateId, 'activate', dto.reason);
  }

  @Post(':corporateId/suspend')
  @RequirePermission('corporate.suspend')
  @SensitiveWrite()
  @ApiOperation({ summary: 'active → suspended.' })
  suspend(
    @Param('corporateId') corporateId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.setStatus(actor.id, corporateId, 'suspend', dto.reason);
  }

  @Post(':corporateId/reactivate')
  @RequirePermission('corporate.activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'suspended → active.' })
  reactivate(
    @Param('corporateId') corporateId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.setStatus(actor.id, corporateId, 'reactivate', dto.reason);
  }

  @Post(':corporateId/terminate')
  @RequirePermission('corporate.terminate')
  @SensitiveWrite()
  @ApiOperation({
    summary: 'active, suspended or inactive → terminated (terminal; history preserved).',
  })
  terminate(
    @Param('corporateId') corporateId: string,
    @Body() dto: StatusReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.setStatus(actor.id, corporateId, 'terminate', dto.reason);
  }
}
