import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CorporateWorkspaceService } from './corporate-workspace.service';
import { UpdateCorporateProfileDto } from './dto/update-corporate-profile.dto';
import { UpdateCorporateSettingsDto } from './dto/update-corporate-settings.dto';

/**
 * Brief §4. Ordinary tenant-member routes — `TenantGuard` already
 * requires active membership in this exact `:corporateId` and rejects a
 * suspended/terminated workspace before any handler here runs. Profile
 * and settings share one controller/service (unlike Academy's separate
 * `ProfileController`/`SettingsController`) since this milestone's scope
 * for both is small enough not to warrant the split.
 */
@ApiTags('corporate-workspace')
@Controller('corporate/:corporateId')
export class CorporateWorkspaceController {
  constructor(private readonly workspace: CorporateWorkspaceService) {}

  @Get('profile')
  @RequirePermission('corp.org.settings')
  @ApiOperation({ summary: "Retrieve this corporate workspace's profile." })
  getProfile(@Param('corporateId') corporateId: string) {
    return this.workspace.getProfile(corporateId);
  }

  @Patch('profile')
  @RequirePermission('corp.org.settings')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update this corporate workspace's profile." })
  updateProfile(
    @Param('corporateId') corporateId: string,
    @Body() dto: UpdateCorporateProfileDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.updateProfile(actor.id, corporateId, dto);
  }

  @Get('settings')
  @RequirePermission('corp.org.settings')
  @ApiOperation({ summary: "Retrieve this corporate workspace's settings." })
  getSettings(@Param('corporateId') corporateId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.workspace.getSettings(actor.id, corporateId);
  }

  @Patch('settings')
  @RequirePermission('corp.org.settings')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update this corporate workspace's settings." })
  updateSettings(
    @Param('corporateId') corporateId: string,
    @Body() dto: UpdateCorporateSettingsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.workspace.updateSettings(actor.id, corporateId, dto);
  }
}
