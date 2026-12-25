import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { NotificationsService } from './notifications.service';

/**
 * Milestone 13 originally built this route backed by its own
 * `corporate/notification-events.service.ts`; Milestone 15 Part A makes
 * `NotificationsService` the one central notification entry point every
 * module uses, so this route now lives here and calls it directly. Mirrors
 * `MeController`'s own no-tenant-param, identity-only shape — seeing your
 * own notifications needs only authentication.
 */
@ApiTags('notifications')
@Controller('me/notifications')
export class NotificationEventsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: "The caller's own notification events." })
  listMine(@Query() query: PaginationQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.notifications.listMine(actor.id, query);
  }
}
