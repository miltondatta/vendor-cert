import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { UpdateAcademyProfileDto } from './dto/update-academy-profile.dto';
import { ProfileService } from './profile.service';

/**
 * Brief §6/§15. Ordinary tenant-member routes (no `@AllowCrossTenant()`):
 * TenantGuard already requires the caller to be an active member of this
 * exact `:academyId`, and (via Milestone 04's extension) rejects outright
 * if the academy itself is suspended/terminated, before any handler here
 * runs — "prevent one Academy from accessing another Academy's profile"
 * is enforced there, not re-implemented per-route.
 */
@ApiTags('academy-profile')
@Controller('academies/:academyId/profile')
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  @Get()
  @RequirePermission('org.view')
  @ApiOperation({ summary: "Retrieve this academy's profile." })
  get(@Param('academyId') academyId: string) {
    return this.profile.get(academyId);
  }

  @Get('completion')
  @RequirePermission('org.view')
  @ApiOperation({ summary: 'Retrieve profile completion status.' })
  completion(@Param('academyId') academyId: string) {
    return this.profile.completion(academyId);
  }

  @Patch()
  @RequirePermission('org.settings')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update this academy's profile." })
  update(
    @Param('academyId') academyId: string,
    @Body() dto: UpdateAcademyProfileDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.profile.update(actor.id, academyId, dto);
  }
}
