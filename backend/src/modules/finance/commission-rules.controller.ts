import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { AllowCrossTenant } from '../../auth/decorators/allow-cross-tenant.decorator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { CommissionRulesService } from './commission-rules.service';
import { CreateCommissionRuleDto } from './dto/create-commission-rule.dto';

/** Brief §13 — platform-only (commission policy is never set by the academy it would apply to), gated by `financial.manage`. */
@ApiTags('commission-rules')
@Controller('platform-admin/commission-rules')
@AllowCrossTenant()
@RequirePermission('financial.manage')
export class CommissionRulesController {
  constructor(private readonly rules: CommissionRulesService) {}

  @Get()
  @ApiOperation({ summary: 'List every commission rule.' })
  list() {
    return this.rules.list();
  }

  @Post()
  @ApiOperation({ summary: 'Create a commission rule.' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateCommissionRuleDto) {
    return this.rules.create(user.id, dto);
  }

  @Post(':ruleId/deactivate')
  @ApiOperation({ summary: 'Deactivate a commission rule.' })
  deactivate(@CurrentUser() user: AuthenticatedUser, @Param('ruleId') ruleId: string) {
    return this.rules.deactivate(user.id, ruleId);
  }
}
