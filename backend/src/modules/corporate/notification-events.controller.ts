import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { NotificationEventsService } from './notification-events.service';

/**
 * Brief §15. The caller's own notification feed — mirrors `MeController`'s
 * no-tenant-param, identity-only shape (no `@RequirePermission`: seeing
 * your own notifications needs only authentication, same as `/me`).
 */
@ApiTags('notifications')
@Controller('me/notifications')
export class NotificationEventsController {
  constructor(private readonly notifications: NotificationEventsService) {}

  @Get()
  @ApiOperation({ summary: "The caller's own notification events." })
  listMine(@Query() query: PaginationQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.notifications.listMine(actor.id, query);
  }
}
