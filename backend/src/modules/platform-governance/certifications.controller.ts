import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CertificationsService } from './certifications.service';
import { CertificationQueryDto } from './dto/certification-query.dto';

/**
 * Milestone 06 §6/§13 — the global, platform-owned certification catalog.
 * Public browse: no `@RequirePermission`, authenticated only — see
 * `CertificationAuthoritiesController`'s doc comment for why. Always
 * restricted to `status: active` rows regardless of any status the caller
 * might pass; draft/inactive/archived rows are only visible through
 * `/platform-admin/certifications` (`certification.manage`).
 */
@ApiTags('certifications')
@Controller('certifications')
export class CertificationsController {
  constructor(private readonly certifications: CertificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Browse the public, active certification catalog.' })
  list(@Query() query: CertificationQueryDto) {
    return this.certifications.list(query, { forPublic: true });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Certification detail (public catalog — active rows only).' })
  getById(@Param('id') id: string) {
    return this.certifications.getById(id, { forPublic: true });
  }
}
