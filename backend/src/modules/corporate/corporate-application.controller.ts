import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { CorporateWorkspaceService } from './corporate-workspace.service';
import { SelfRegisterCorporateDto } from './dto/self-register-corporate.dto';

/**
 * Brief §1.2/§6 — the self-service entry point missing before this task
 * (see `docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` §8/§14.2):
 * any authenticated user may submit an application to register their own
 * Corporate workspace, landing in the exact same `platform-admin/corporate`
 * review queue `CorporateAdminController` already serves. No
 * `@RequirePermission` — only authentication is required, since this
 * creates nothing more privileged than a `pending_approval` account naming
 * the caller as primary administrator. No `:corporateId` path param either
 * (there is no tenant to belong to until this call creates one), so
 * `TenantGuard` is a no-op here by construction.
 */
@ApiTags('corporate-application')
@Controller('corporate/apply')
export class CorporateApplicationController {
  constructor(private readonly workspace: CorporateWorkspaceService) {}

  @Post()
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Apply to register your own Corporate workspace. Creates a pending account for Platform Admin approval — never grants Corporate Owner directly.',
  })
  apply(@Body() dto: SelfRegisterCorporateDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.workspace.applySelfService(actor.id, dto);
  }
}
