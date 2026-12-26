import { Body, Controller, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AcademiesAdminService } from './academies-admin.service';
import { SelfRegisterAcademyDto } from './dto/self-register-academy.dto';

/**
 * Brief §1.2/§6 — the self-service entry point missing before this task
 * (see `docs/KEYCLOAK_AUTHORIZATION_ARCHITECTURE_AUDIT.md` §8/§14.2):
 * any authenticated user may submit an application to register their own
 * Academy, landing in the exact same `platform-admin/academies` review
 * queue `AcademiesAdminController` already serves. No `@RequirePermission`
 * — only authentication is required, since this creates nothing more
 * privileged than a pending, unapproved application naming the caller as
 * applicant. No `:academyId` path param either (there is no tenant to
 * belong to until this call creates one), so `TenantGuard` is a no-op here
 * by construction, not by an `@AllowCrossTenant()` exemption.
 */
@ApiTags('academy-application')
@Controller('academies/apply')
export class AcademyApplicationController {
  constructor(private readonly academies: AcademiesAdminService) {}

  @Post()
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Apply to register your own Academy. Creates a pending application for Platform Admin review — never grants Academy Owner directly.',
  })
  apply(@Body() dto: SelfRegisterAcademyDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.academies.applySelfService(actor.id, dto);
  }
}
