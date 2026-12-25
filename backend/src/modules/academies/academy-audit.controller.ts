import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/authenticated-user';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AcademyAuditService } from './academy-audit.service';
import { AcademyAuditQueryDto } from './dto/academy-audit-query.dto';

@ApiTags('academy-audit')
@Controller('academies/:academyId/audit-logs')
export class AcademyAuditController {
  constructor(private readonly auditQuery: AcademyAuditService) {}

  @Get()
  @RequirePermission('org.view')
  @ApiOperation({
    summary: "List this academy's audit trail (date/actor/action/target filters, paginated).",
  })
  list(
    @Param('academyId') academyId: string,
    @Query() query: AcademyAuditQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.auditQuery.list(actor.id, academyId, query);
  }
}
