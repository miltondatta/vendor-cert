import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PlanAudience } from '@prisma/client';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { PlansAdminService } from './plans-admin.service';

/**
 * Brief §12/`API_SPECIFICATION.md` §17: "Catalogue ... permission:
 * public" — any authenticated user may browse plans (a subscriber must
 * be able to see what it could subscribe/upgrade to); no permission
 * beyond ordinary authentication (`AuthGuard`, applied globally) is
 * required. Deliberately a separate controller/path from
 * `PlansAdminController` rather than a per-route permission exception on
 * the same class, so "which routes here need no permission at all" stays
 * as visible as `AcademiesAdminController`'s own `@AllowCrossTenant()`
 * convention makes "which routes skip tenant membership."
 */
@ApiTags('subscription-plans')
@Controller('subscription-plans')
export class PlansCatalogController {
  constructor(private readonly plans: PlansAdminService) {}

  @Get()
  @ApiOperation({ summary: 'Browse active subscription plans, optionally filtered by audience.' })
  list(@Query() query: PaginationQueryDto & { audience?: PlanAudience }) {
    return this.plans.listPublic(query);
  }

  @Get(':planId')
  @ApiOperation({ summary: "An active plan's current version and entitlements." })
  getById(@Param('planId') planId: string) {
    return this.plans.getPublicById(planId);
  }
}
