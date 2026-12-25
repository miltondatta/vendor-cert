import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { NotificationTemplatesService } from './notification-templates.service';
import {
  CreateNotificationTemplateDto,
  CreateNotificationTemplateVersionDto,
} from './dto/notification-template.dto';

/** Brief §6 — platform-admin notification template management, never exposed to Academy/Corporate callers. */
@ApiTags('notification-templates')
@Controller('platform-admin/notification-templates')
@AllowCrossTenant()
@RequirePermission('notification.template.manage')
export class NotificationTemplatesController {
  constructor(private readonly templates: NotificationTemplatesService) {}

  @Get()
  @ApiOperation({ summary: 'List notification templates, optionally filtered by event type.' })
  list(@Query('eventType') eventType?: string) {
    return this.templates.list(eventType);
  }

  @Get(':templateId')
  @ApiOperation({ summary: 'Template detail with full version history.' })
  getById(@Param('templateId') templateId: string) {
    return this.templates.getByIdOrThrow(templateId);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a template for an (eventType, channel, language) combination.' })
  create(@Body() dto: CreateNotificationTemplateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.templates.create(actor.id, dto);
  }

  @Post(':templateId/versions')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Add a new draft version to a template.' })
  addVersion(
    @Param('templateId') templateId: string,
    @Body() dto: CreateNotificationTemplateVersionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.addVersion(actor.id, templateId, dto);
  }

  @Post(':templateId/versions/:versionId/activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Make this version the one active/current version for its template.' })
  activate(
    @Param('templateId') templateId: string,
    @Param('versionId') versionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.templates.activateVersion(actor.id, templateId, versionId);
  }
}
