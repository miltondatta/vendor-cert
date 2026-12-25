import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { WorkspaceService } from './workspace.service';

@ApiTags('academy-workspace')
@Controller('academies/:academyId/workspace')
export class WorkspaceController {
  constructor(private readonly workspace: WorkspaceService) {}

  @Get('summary')
  @RequirePermission('org.view')
  @ApiOperation({
    summary: 'Academy workspace summary (profile + membership counts + key settings).',
  })
  summary(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workspace.summary(actor.id, academyId);
  }

  @Get('status')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Academy and onboarding-application status.' })
  status(@Param('academyId') academyId: string) {
    return this.workspace.status(academyId);
  }

  @Get('membership-summary')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Membership counts by status.' })
  membershipSummary(
    @Param('academyId') academyId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.membershipSummary(actor.id, academyId);
  }

  @Get('activities')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Recent academy activity (from the audit trail).' })
  activities(
    @Param('academyId') academyId: string,
    @Query('limit') limit: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.recentActivities(actor.id, academyId, limit ? Number(limit) : undefined);
  }

  @Get('stats')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Basic academy statistics (only for implemented features).' })
  stats(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workspace.stats(actor.id, academyId);
  }
}
