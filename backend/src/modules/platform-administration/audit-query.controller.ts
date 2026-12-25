import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../auth/decorators/require-permission.decorator';
import { AuditQueryDto } from './dto/audit-query.dto';
import { AuditQueryService } from './audit-query.service';

@ApiTags('platform-admin-audit')
@Controller('platform-admin/audit-logs')
export class AuditQueryController {
  constructor(private readonly auditQuery: AuditQueryService) {}

  @Get()
  @RequirePermission('audit.view')
  @ApiOperation({ summary: 'Query the platform-wide administrative audit trail.' })
  list(@Query() query: AuditQueryDto) {
    return this.auditQuery.list(query);
  }

  @Get(':auditId')
  @RequirePermission('audit.view')
  @ApiOperation({ summary: 'Single audit entry.' })
  getById(@Param('auditId') auditId: string) {
    return this.auditQuery.getById(auditId);
  }
}
