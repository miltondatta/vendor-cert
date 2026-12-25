import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { NotificationPreferencesService } from './notification-preferences.service';
import { SetNotificationPreferenceDto } from './dto/notification-preference.dto';

/** Mirrors `GET /me/notifications`'s own no-tenant-param, identity-only shape — managing your own preferences needs only authentication. */
@ApiTags('notification-preferences')
@Controller('me/notification-preferences')
export class NotificationPreferencesController {
  constructor(private readonly preferences: NotificationPreferencesService) {}

  @Get()
  @ApiOperation({ summary: "The caller's own notification preferences." })
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.preferences.list(actor.id);
  }

  @Put()
  @ApiOperation({ summary: 'Set (create or update) one event-category/channel preference.' })
  set(@Body() dto: SetNotificationPreferenceDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.preferences.set(actor.id, dto);
  }
}
