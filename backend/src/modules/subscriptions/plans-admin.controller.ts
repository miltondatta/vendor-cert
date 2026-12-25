import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PlanStatus } from '@prisma/client';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { SensitiveWrite } from '../../common/rate-limit/sensitive-write.decorator';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { CreatePlanVersionDto } from './dto/create-plan-version.dto';
import { CreatePlanDto } from './dto/create-plan.dto';
import { PlansAdminService } from './plans-admin.service';

/**
 * Brief §12 "Platform Administration" — plan *management* (create/
 * version/activate/deactivate/retire) is a global, cross-tenant surface
 * by nature (a plan is not owned by any one Academy/Corporate), gated
 * solely by `plan.manage` — the same pattern `AcademiesAdminController`
 * uses. Plan *browsing* lives on the separate, unguarded
 * `PlansCatalogController` below (`API_SPECIFICATION.md` §17: "Catalogue
 * ... permission: public") — a subscriber has to be able to see what it
 * could upgrade to before any admin permission is relevant.
 */
@ApiTags('subscription-plans')
@Controller('platform-admin/subscription-plans')
@AllowCrossTenant()
@RequirePermission('plan.manage')
export class PlansAdminController {
  constructor(private readonly plans: PlansAdminService) {}

  @Get()
  @ApiOperation({ summary: 'List every plan (any status) with its current version.' })
  list(@Query() query: PaginationQueryDto & { status?: PlanStatus }) {
    return this.plans.list(query);
  }

  @Get(':planId')
  @ApiOperation({
    summary: 'Plan detail with every version (including draft/retired) and their entitlements.',
  })
  getById(@Param('planId') planId: string) {
    return this.plans.getById(planId);
  }

  @Post()
  @SensitiveWrite()
  @ApiOperation({ summary: 'Create a new subscription plan (no versions yet).' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreatePlanDto) {
    return this.plans.create(user.id, dto);
  }

  @Post(':planId/activate')
  @SensitiveWrite()
  @ApiOperation({ summary: 'Activate a plan — visible/selectable for new subscriptions.' })
  activate(@CurrentUser() user: AuthenticatedUser, @Param('planId') planId: string) {
    return this.plans.setStatus(user.id, planId, PlanStatus.active);
  }

  @Post(':planId/deactivate')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Deactivate a plan — existing subscriptions are unaffected; it stops being offered to new ones.',
  })
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('planId') planId: string) {
    return this.plans.setStatus(user.id, planId, PlanStatus.inactive);
  }

  @Post(':planId/versions')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Create a new plan version (billing interval, price metadata, trial length, full entitlement list) — becomes the current version; existing subscriptions keep their own pinned version.',
  })
  createVersion(
    @CurrentUser() user: AuthenticatedUser,
    @Param('planId') planId: string,
    @Body() dto: CreatePlanVersionDto,
  ) {
    return this.plans.createVersion(user.id, planId, dto);
  }

  @Patch(':planId/versions/:versionId/retire')
  @SensitiveWrite()
  @ApiOperation({
    summary:
      'Mark an old, non-current version retired (reference-only metadata; never blocks existing subscriptions pinned to it).',
  })
  retireVersion(@Param('versionId') versionId: string) {
    return this.plans.retireVersion(versionId);
  }
}
