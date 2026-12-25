import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { UpdateSettingsDto } from './dto/update-settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('academy-settings')
@Controller('academies/:academyId/settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermission('org.view')
  @ApiOperation({ summary: "This academy's operational/preference settings." })
  get(@Param('academyId') academyId: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.settings.get(actor.id, academyId);
  }

  @Patch()
  @RequirePermission('org.settings')
  @SensitiveWrite()
  @ApiOperation({ summary: "Update this academy's settings." })
  update(
    @Param('academyId') academyId: string,
    @Body() dto: UpdateSettingsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settings.update(actor.id, academyId, dto);
  }
}
