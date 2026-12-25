import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { DashboardService } from './dashboard.service';

/**
 * Gated on `academy.view` rather than a dedicated "dashboard" permission:
 * in the current role catalogue, every platform role that holds
 * `academy.view` (Super Admin, Platform Admin, Platform Support) also
 * holds `user.view`, so the two are equivalent for this read-only overview
 * — see MILESTONE_04_REPORT.md for why no new permission string was added
 * just for this.
 */
@ApiTags('platform-admin-dashboard')
@Controller('platform-admin/dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('overview')
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'User/academy/application counts and recent activity.' })
  overview() {
    return this.dashboard.overview();
  }

  @Get('users')
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'Recently registered users.' })
  recentUsers(@Query('take') take?: string) {
    return this.dashboard.recentUserRegistrations(take ? Number(take) : undefined);
  }

  @Get('academies')
  @RequirePermission('academy.view')
  @ApiOperation({ summary: 'Recent academy status changes.' })
  recentAcademyChanges(@Query('take') take?: string) {
    return this.dashboard.recentAcademyStatusChanges(take ? Number(take) : undefined);
  }

  @Get('recent-activities')
  @RequirePermission('audit.view')
  @ApiOperation({ summary: 'Most recent administrative audit events, platform-wide.' })
  recentActivities() {
    return this.dashboard.overview().then((o) => o.recentActivity);
  }
}
