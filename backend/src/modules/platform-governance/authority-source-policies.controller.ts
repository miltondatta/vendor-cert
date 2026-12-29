import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import { AuthoritySourcePoliciesService } from './authority-source-policies.service';
import { UpdateAuthoritySourcePolicyDto } from './dto/update-authority-source-policy.dto';

/**
 * Phase 1 Task 1.3/1.5 — `CERTIFICATION_TEMPLATE_API_AND_MODULE_DESIGN.md`
 * §3.1. One row per authority, so `PUT` (not `POST`/`PATCH`) both creates
 * and updates it. Reads use `certification.template.view` for the same
 * "single-permission stand-in for an OR" reason as
 * `CertificationExamsController`; writes need `authority.manage`.
 */
@ApiTags('platform-admin-authority-source-policies')
@Controller('platform-admin/certification-authorities/:authorityId/source-policy')
export class AuthoritySourcePoliciesController {
  constructor(private readonly policies: AuthoritySourcePoliciesService) {}

  @Get()
  @RequirePermission('certification.template.view')
  @ApiOperation({
    summary:
      'This authority\'s source policy, or the manual-only/AI-disabled default when no row exists yet.',
  })
  async get(@Param('authorityId') authorityId: string) {
    const [row, effective] = await Promise.all([
      this.policies.getByAuthorityId(authorityId),
      this.policies.effectivePolicy(authorityId),
    ]);
    return { policy: row, effective };
  }

  @Put()
  @RequirePermission('authority.manage')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create or update this authority\'s source policy.' })
  upsert(
    @Param('authorityId') authorityId: string,
    @Body() dto: UpdateAuthoritySourcePolicyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.policies.upsert(actor.id, authorityId, dto);
  }
}
